using NAudio.Wave;

// v627: WASAPI Loopback 录音 (NAudio), 录制默认输出设备真实声卡数据
if (args.Length < 2) throw new ArgumentException("usage: AudioLoopbackRecorder <out.wav> <seconds>");
var output = args[0];
var seconds = Math.Clamp(int.Parse(args[1]), 1, 60);
Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(output))!);
using var capture = new WasapiLoopbackCapture();
using var writer = new WaveFileWriter(output, capture.WaveFormat);
var done = new ManualResetEventSlim(false);
capture.DataAvailable += (_, e) => writer.Write(e.Buffer, 0, e.BytesRecorded);
capture.RecordingStopped += (_, _) => done.Set();
capture.StartRecording();
// 初始化 WASAPI 可能耗时数十至数百 ms；测试必须以真正开始采集的时刻为时间原点。
Console.WriteLine("ready");
Console.Out.Flush();
await Task.Delay(TimeSpan.FromSeconds(seconds));
capture.StopRecording();
await Task.Run(() => done.Wait(TimeSpan.FromSeconds(3)));
Console.WriteLine($"recorded={output} format={capture.WaveFormat.SampleRate}Hz/{capture.WaveFormat.Channels}ch/{capture.WaveFormat.BitsPerSample}bit");
