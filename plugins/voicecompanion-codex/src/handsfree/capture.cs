using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace VoiceCompanion {
    // Process-local WinMM capture. No files, network, permission changes, or retries.
    public static class NativeCapture {
        [StructLayout(LayoutKind.Sequential, Pack = 2)]
        struct WaveFormat {
            public ushort tag, channels;
            public uint samplesPerSecond, bytesPerSecond;
            public ushort blockAlign, bits, extra;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct WaveHeader {
            public IntPtr data;
            public uint length, recorded;
            public UIntPtr user;
            public uint flags, loops;
            public IntPtr next;
            public UIntPtr reserved;
        }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct WaveCaps {
            public ushort manufacturer, product;
            public uint version;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name;
            public uint formats;
            public ushort channels, reserved;
        }
        [DllImport("winmm.dll")] static extern uint waveInGetNumDevs();
        [DllImport("winmm.dll")] static extern uint waveInOpen(out IntPtr handle, uint device, ref WaveFormat format, IntPtr callback, IntPtr instance, uint flags);
        [DllImport("winmm.dll")] static extern uint waveInGetID(IntPtr handle, out uint device);
        [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern uint waveInGetDevCapsW(UIntPtr device, out WaveCaps caps, uint size);
        [DllImport("winmm.dll")] static extern uint waveInPrepareHeader(IntPtr handle, IntPtr header, uint size);
        [DllImport("winmm.dll")] static extern uint waveInUnprepareHeader(IntPtr handle, IntPtr header, uint size);
        [DllImport("winmm.dll")] static extern uint waveInAddBuffer(IntPtr handle, IntPtr header, uint size);
        [DllImport("winmm.dll")] static extern uint waveInStart(IntPtr handle);
        [DllImport("winmm.dll")] static extern uint waveInReset(IntPtr handle);
        [DllImport("winmm.dll")] static extern uint waveInClose(IntPtr handle);

        sealed class NativeFailure : Exception {
            public readonly string Code;
            public NativeFailure(string code) { Code = code; }
        }
        static void Require(uint result, string operation) {
            if (result != 0) throw new NativeFailure("WINMM_" + operation + "_" + result);
        }
        static string SafeName(string value) {
            var result = new StringBuilder();
            foreach (char c in value ?? "") {
                if (result.Length == 80) break;
                result.Append(c >= 32 && c <= 126 && c != '"' && c != '\\' ? c : '_');
            }
            return result.ToString();
        }
        public static string Check() {
            return "{\"compiled\":true,\"deviceCount\":" + waveInGetNumDevs() + ",\"openedDevice\":false}";
        }
        public static int Run() {
            var clock = Stopwatch.StartNew();
            long lastLease = clock.ElapsedMilliseconds;
            long stopAt = -1;
            string stopReason = "stop";
            int stopped = 0, finished = 0;
            var firstLease = new ManualResetEvent(false);
            Action<string> stop = delegate(string reason) {
                if (Interlocked.CompareExchange(ref stopped, 1, 0) == 0) {
                    stopReason = reason;
                    Interlocked.Exchange(ref stopAt, clock.ElapsedMilliseconds);
                }
            };
            var input = new Thread(delegate() {
                try {
                    string line;
                    while ((line = Console.In.ReadLine()) != null) {
                        if (line == "LEASE") { Interlocked.Exchange(ref lastLease, clock.ElapsedMilliseconds); firstLease.Set(); }
                        else if (line == "STOP") { stop("stop"); return; }
                        else { stop("error"); return; }
                    }
                    stop("eof");
                } catch { stop("eof"); }
            });
            input.IsBackground = true;
            input.Start();
            var watchdog = new Thread(delegate() {
                while (Volatile.Read(ref finished) == 0) {
                    long now = clock.ElapsedMilliseconds;
                    if (now - Interlocked.Read(ref lastLease) >= 3000) stop("lease");
                    long deadline = Interlocked.Read(ref stopAt);
                    // Even a stuck driver call or blocked stdout cannot orphan the device.
                    if (deadline >= 0 && now - deadline >= 500) Environment.Exit(3);
                    Thread.Sleep(20);
                }
            });
            watchdog.IsBackground = true;
            watchdog.Start();
            IntPtr handle = IntPtr.Zero;
            var headers = new IntPtr[8];
            var buffers = new IntPtr[8];
            var prepared = new bool[8];
            uint headerSize = (uint)Marshal.SizeOf(typeof(WaveHeader));
            var output = new BlockingCollection<byte[]>(25);
            int outputFailed = 0;
            var writer = new Thread(delegate() {
                try {
                    var stream = Console.OpenStandardOutput();
                    foreach (var bytes in output.GetConsumingEnumerable()) { stream.Write(bytes, 0, bytes.Length); stream.Flush(); }
                } catch { Interlocked.Exchange(ref outputFailed, 1); stop("error"); }
            });
            writer.IsBackground = true;
            int exit = 0;
            bool closed = false;
            try {
                // A live lease is required before opening the device.
                while (!firstLease.WaitOne(20) && Volatile.Read(ref stopped) == 0) { }
                if (Volatile.Read(ref stopped) != 0) {
                    Console.Error.WriteLine("{\"type\":\"not-opened\",\"reason\":\"" + stopReason + "\"}");
                    return 0;
                }
                var format = new WaveFormat { tag = 1, channels = 1, samplesPerSecond = 16000,
                    bytesPerSecond = 32000, blockAlign = 2, bits = 16, extra = 0 };
                Require(waveInOpen(out handle, 0xffffffff, ref format, IntPtr.Zero, IntPtr.Zero, 0), "OPEN");
                uint device;
                Require(waveInGetID(handle, out device), "DEVICE");
                WaveCaps caps;
                Require(waveInGetDevCapsW(new UIntPtr(device), out caps, (uint)Marshal.SizeOf(typeof(WaveCaps))), "CAPS");
                for (int i = 0; i < headers.Length; i++) {
                    buffers[i] = Marshal.AllocHGlobal(640);
                    headers[i] = Marshal.AllocHGlobal((int)headerSize);
                    var header = new WaveHeader { data = buffers[i], length = 640 };
                    Marshal.StructureToPtr(header, headers[i], false);
                    Require(waveInPrepareHeader(handle, headers[i], headerSize), "PREPARE"); prepared[i] = true;
                    Require(waveInAddBuffer(handle, headers[i], headerSize), "BUFFER");
                }
                Console.Error.WriteLine("{\"type\":\"ready\",\"deviceId\":" + device + ",\"deviceName\":\"" + SafeName(caps.name) +
                    "\",\"sampleRate\":16000,\"channels\":1,\"bits\":16}");
                writer.Start();
                if (Volatile.Read(ref stopped) == 0) Require(waveInStart(handle), "START");
                int next = 0;
                while (Volatile.Read(ref stopped) == 0) {
                    if (Volatile.Read(ref outputFailed) != 0) throw new NativeFailure("CAPTURE_OUTPUT_FAILED");
                    var header = (WaveHeader)Marshal.PtrToStructure(headers[next], typeof(WaveHeader));
                    if ((header.flags & 1) == 0) { Thread.Sleep(5); continue; }
                    if (header.recorded != 640) throw new NativeFailure("CAPTURE_INCOMPLETE_FRAME");
                    var bytes = new byte[640];
                    Marshal.Copy(header.data, bytes, 0, bytes.Length);
                    if (!output.TryAdd(bytes)) throw new NativeFailure("CAPTURE_BACKPRESSURE");
                    Require(waveInAddBuffer(handle, headers[next], headerSize), "REQUEUE");
                    next = (next + 1) % headers.Length;
                }
            } catch (NativeFailure error) {
                Console.Error.WriteLine("{\"type\":\"error\",\"code\":\"" + error.Code + "\"}"); exit = 2; stop("error");
            } catch {
                Console.Error.WriteLine("{\"type\":\"error\",\"code\":\"NATIVE_CAPTURE_FAILED\"}"); exit = 2; stop("error");
            } finally {
                if (handle != IntPtr.Zero) {
                    bool clean = waveInReset(handle) == 0;
                    for (int i = 0; i < headers.Length; i++) {
                        if (prepared[i] && waveInUnprepareHeader(handle, headers[i], headerSize) != 0) clean = false;
                    }
                    closed = waveInClose(handle) == 0;
                    if (!clean || !closed) { exit = 2; Console.Error.WriteLine("{\"type\":\"error\",\"code\":\"WINMM_CLOSE_FAILED\"}"); }
                    // Do not free memory while a failed driver might still own it. Process exit releases it.
                    if (closed) for (int i = 0; i < headers.Length; i++) {
                        if (headers[i] != IntPtr.Zero) Marshal.FreeHGlobal(headers[i]);
                        if (buffers[i] != IntPtr.Zero) Marshal.FreeHGlobal(buffers[i]);
                    }
                }
                output.CompleteAdding();
                if (closed) Console.Error.WriteLine("{\"type\":\"closed\",\"reason\":\"" + stopReason + "\"}");
                Volatile.Write(ref finished, 1);
            }
            return exit;
        }
    }
}
