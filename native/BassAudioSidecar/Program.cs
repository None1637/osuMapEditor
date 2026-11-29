using System.Text.Json;
using System.Text.Json.Nodes;
using ManagedBass;
using ManagedBass.Fx;

// v599/v629: lazer 同源 BASS FX Tempo 侧车。Tempo 流直接连接输出设备，
// 位置查询与声音共用同一个流，不经过额外混音器，也不做固定值或动态延迟补偿。
internal static class Program
{
    private static int stream;
    private static bool playing;
    private static int currentRequestId;
    private static double currentRate = 1;
    private static readonly object sync = new();

    private static void Send(object value)
    {
        Console.WriteLine(JsonSerializer.Serialize(value));
        Console.Out.Flush();
    }

    private static double PositionSeconds() => stream == 0 ? 0
        : Bass.ChannelBytes2Seconds(stream, Bass.ChannelGetPosition(stream, PositionFlags.Bytes));

    private static void FreeStream()
    {
        playing = false;
        if (stream != 0)
        {
            Bass.ChannelStop(stream);
            Bass.StreamFree(stream);
            stream = 0;
        }
    }

    private static void Play(JsonObject cmd)
    {
        lock (sync)
        {
            FreeStream();
            var file = cmd["path"]!.GetValue<string>();
            var requestId = cmd["requestId"]?.GetValue<int>() ?? 0;
            var rate = cmd["rate"]?.GetValue<double>() ?? 1;
            var volume = cmd["volume"]?.GetValue<double>() ?? 1;
            var offset = cmd["offset"]?.GetValue<double>() ?? 0;
            try
            {
                var decode = Bass.CreateStream(file, 0, 0, BassFlags.Decode | BassFlags.Unicode);
                if (decode == 0) throw new InvalidOperationException($"BASS.CreateStream: {Bass.LastError}; exists={File.Exists(file)}; path={file}");
                // v630: 中途起播先定位原始解码流，再创建 Tempo。对 Tempo 流 seek 会让 MP3
                // 的实际发声位置与 ChannelGetPosition 返回值分离，造成音乐早于时间轴。
                if (offset > 0 && !Bass.ChannelSetPosition(decode, Bass.ChannelSeconds2Bytes(decode, offset), PositionFlags.Bytes))
                    throw new InvalidOperationException($"BASS.ChannelSetPosition: {Bass.LastError}");
                stream = BassFx.TempoCreate(decode, BassFlags.FxFreeSource);
                if (stream == 0) throw new InvalidOperationException($"BASS_FX_TempoCreate: {Bass.LastError}");
                // lazer PlaybackControl → AdjustableProperty.Tempo: BASS_ATTRIB_TEMPO 为相对百分比，音高不变。
                if (!Bass.ChannelSetAttribute(stream, ChannelAttribute.Tempo, (rate - 1) * 100))
                    throw new InvalidOperationException($"BASS_ATTRIB_TEMPO: {Bass.LastError}");
                Bass.ChannelSetAttribute(stream, ChannelAttribute.Volume, volume);
                if (!Bass.ChannelPlay(stream, false)) throw new InvalidOperationException($"BASS.ChannelPlay: {Bass.LastError}");
                currentRequestId = requestId;
                currentRate = rate;
                playing = true;
                Send(new { type = "play-ack", requestId, ok = true, rate, seconds = PositionSeconds() });
            }
            catch (Exception ex)
            {
                FreeStream();
                Send(new { type = "play-ack", requestId, ok = false, error = ex.Message });
            }
        }
    }

    public static void Main()
    {
        Console.InputEncoding = new System.Text.UTF8Encoding(false);
        Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        Environment.CurrentDirectory = Path.Combine(AppContext.BaseDirectory, "lib");
        if (!Bass.Init(-1, 48000, DeviceInitFlags.Default, IntPtr.Zero))
        {
            Send(new { type = "init-error", error = $"BASS.Init: {Bass.LastError}" });
            return;
        }
        Send(new { type = "ready" });
        try
        {
            while (Console.ReadLine() is { } line)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                var cmd = JsonNode.Parse(line)!.AsObject();
                var type = cmd["type"]?.GetValue<string>();
                lock (sync)
                {
                    switch (type)
                    {
                        case "play": Play(cmd); break;
                        case "pause":
                            if (stream != 0) Bass.ChannelPause(stream);
                            playing = false;
                            Send(new { type = "pause-ack" });
                            break;
                        case "resume":
                            if (stream == 0) { Send(new { type = "play-ack", requestId = currentRequestId, ok = false, error = "no paused stream" }); break; }
                            currentRequestId = cmd["requestId"]?.GetValue<int>() ?? currentRequestId;
                            if (!Bass.ChannelPlay(stream, false)) { Send(new { type = "play-ack", requestId = currentRequestId, ok = false, error = $"BASS.ChannelPlay: {Bass.LastError}" }); break; }
                            playing = true;
                            Send(new { type = "play-ack", requestId = currentRequestId, ok = true, rate = currentRate, seconds = PositionSeconds() });
                            break;
                        case "position":
                            var positionRequestId = cmd["requestId"]?.GetValue<int>() ?? currentRequestId;
                            Send(new { type = "position", requestId = positionRequestId, playing, seconds = PositionSeconds() });
                            break;
                        case "stop": FreeStream(); Send(new { type = "stop-ack" }); break;
                        case "volume":
                            if (stream != 0) Bass.ChannelSetAttribute(stream, ChannelAttribute.Volume, cmd["volume"]!.GetValue<double>());
                            break;
                        case "shutdown": FreeStream(); return;
                    }
                }
            }
        }
        finally
        {
            FreeStream();
            Bass.Free();
        }
    }
}
