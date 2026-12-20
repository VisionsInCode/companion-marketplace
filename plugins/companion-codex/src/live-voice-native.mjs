// Native streaming playback is process-local. Its control pipe never writes audio
// to disk, and a lease/EOF watchdog closes the process if its owner disappears.
export const LIVE_PLAYBACK_CSHARP = String.raw`
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
namespace VoiceCompanion {
  public static class LivePlayback {
    [StructLayout(LayoutKind.Sequential, Pack=2)] struct Format {
      public ushort tag, channels; public uint rate, bytes; public ushort align, bits, extra;
    }
    [StructLayout(LayoutKind.Sequential)] struct Header {
      public IntPtr data; public uint length, recorded; public UIntPtr user;
      public uint flags, loops; public IntPtr next; public UIntPtr reserved;
    }
    sealed class Block { public IntPtr header, data; public int length; }
    [DllImport("winmm.dll")] static extern uint waveOutGetNumDevs();
    [DllImport("winmm.dll")] static extern uint waveOutOpen(out IntPtr handle,uint device,ref Format format,IntPtr callback,IntPtr instance,uint flags);
    [DllImport("winmm.dll")] static extern uint waveOutPrepareHeader(IntPtr handle,IntPtr header,uint size);
    [DllImport("winmm.dll")] static extern uint waveOutUnprepareHeader(IntPtr handle,IntPtr header,uint size);
    [DllImport("winmm.dll")] static extern uint waveOutWrite(IntPtr handle,IntPtr header,uint size);
    [DllImport("winmm.dll")] static extern uint waveOutReset(IntPtr handle);
    [DllImport("winmm.dll")] static extern uint waveOutClose(IntPtr handle);
    static void Require(uint result) { if(result!=0) throw new Exception(); }
    public static string Check() { return "{\"compiled\":true,\"deviceCount\":"+waveOutGetNumDevs()+",\"openedDevice\":false}"; }
    public static int Run() {
      var clock=Stopwatch.StartNew(); long lease=0, stopAt=-1, buffered=0;
      int stop=0, finished=0, reset=0; bool clean=true, opened=false, playing=false;
      var first=new ManualResetEvent(false); var commands=new BlockingCollection<byte[]>(100);
      Action halt=delegate { if(Interlocked.Exchange(ref stop,1)==0) Interlocked.Exchange(ref stopAt,clock.ElapsedMilliseconds); };
      var reader=new Thread(delegate() { try {
        string line; while((line=Console.In.ReadLine())!=null) {
          if(line=="LEASE") { Interlocked.Exchange(ref lease,clock.ElapsedMilliseconds); first.Set(); }
          else if(line=="STOP") { halt(); return; }
          else if(line=="CLEAR") { Interlocked.Exchange(ref reset,1); byte[] drop; while(commands.TryTake(out drop)) Interlocked.Add(ref buffered,-drop.Length); }
          else if(line.StartsWith("AUDIO ") && line.Length<=64006) {
            byte[] bytes=Convert.FromBase64String(line.Substring(6));
            if(bytes.Length==0 || bytes.Length>48000 || bytes.Length%2!=0 || Interlocked.Add(ref buffered,bytes.Length)>96000 || !commands.TryAdd(bytes)) { halt(); return; }
          } else { halt(); return; }
        } halt();
      } catch { halt(); } }); reader.IsBackground=true; reader.Start();
      var watchdog=new Thread(delegate() { while(Volatile.Read(ref finished)==0) {
        long now=clock.ElapsedMilliseconds;
        if(now-Interlocked.Read(ref lease)>=3000) halt();
        long deadline=Interlocked.Read(ref stopAt);
        if(deadline>=0 && now-deadline>=700) Environment.Exit(3);
        Thread.Sleep(20);
      } }); watchdog.IsBackground=true; watchdog.Start();
      IntPtr handle=IntPtr.Zero; uint size=(uint)Marshal.SizeOf(typeof(Header));
      var blocks=new List<Block>(); int exit=0;
      try {
        Console.Error.WriteLine("{\"type\":\"prepared\"}");
        while(!first.WaitOne(20) && Volatile.Read(ref stop)==0) {}
        if(Volatile.Read(ref stop)!=0) { Console.Error.WriteLine("{\"type\":\"not-opened\"}"); return 0; }
        var format=new Format { tag=1,channels=1,rate=24000,bytes=48000,align=2,bits=16,extra=0 };
        Require(waveOutOpen(out handle,0xffffffff,ref format,IntPtr.Zero,IntPtr.Zero,0)); opened=true;
        Console.Error.WriteLine("{\"type\":\"ready\",\"sampleRate\":24000,\"channels\":1,\"bits\":16}");
        while(Volatile.Read(ref stop)==0) {
          if(Interlocked.Exchange(ref reset,0)==1) Require(waveOutReset(handle));
          for(int i=blocks.Count-1;i>=0;i--) {
            Header header=(Header)Marshal.PtrToStructure(blocks[i].header,typeof(Header));
            if((header.flags&1)==0) continue;
            Require(waveOutUnprepareHeader(handle,blocks[i].header,size));
            Interlocked.Add(ref buffered,-blocks[i].length);
            Marshal.FreeHGlobal(blocks[i].header); Marshal.FreeHGlobal(blocks[i].data); blocks.RemoveAt(i);
          }
          // Bound native queued audio. Backpressure fails the call instead of accumulating delay.
          if(blocks.Count>=100) throw new Exception();
          if(playing && blocks.Count==0 && commands.Count==0) { playing=false; Console.Error.WriteLine("{\"type\":\"playback-idle\"}"); }
          byte[] bytes;
          if(!commands.TryTake(out bytes,5)) continue;
          var block=new Block { data=Marshal.AllocHGlobal(bytes.Length), header=Marshal.AllocHGlobal((int)size), length=bytes.Length };
          Marshal.Copy(bytes,0,block.data,bytes.Length);
          Marshal.StructureToPtr(new Header {data=block.data,length=(uint)bytes.Length},block.header,false);
          blocks.Add(block); Require(waveOutPrepareHeader(handle,block.header,size)); Require(waveOutWrite(handle,block.header,size));
          if(!playing) { playing=true; Console.Error.WriteLine("{\"type\":\"playback-started\"}"); }
        }
      } catch { exit=2; Console.Error.WriteLine("{\"type\":\"error\",\"code\":\"LIVE_PLAYBACK_FAILED\"}"); halt(); }
      finally {
        if(opened) {
          clean=waveOutReset(handle)==0;
          foreach(var block in blocks) if(waveOutUnprepareHeader(handle,block.header,size)!=0) clean=false;
          if(waveOutClose(handle)!=0) clean=false;
          if(clean) foreach(var block in blocks) { Marshal.FreeHGlobal(block.header); Marshal.FreeHGlobal(block.data); }
          if(clean) Console.Error.WriteLine("{\"type\":\"closed\"}"); else exit=2;
        }
        Volatile.Write(ref finished,1);
      }
      return exit;
    }
  }
}`;

export function livePlaybackScript(checkOnly = false) {
  return `$ErrorActionPreference = 'Stop'\n$ProgressPreference = 'SilentlyContinue'\ntry {\nAdd-Type -TypeDefinition @'\n${LIVE_PLAYBACK_CSHARP}\n'@\n${checkOnly ? '[Console]::Out.WriteLine([VoiceCompanion.LivePlayback]::Check())' : 'exit [VoiceCompanion.LivePlayback]::Run()'}\n} catch { [Console]::Error.WriteLine('{"type":"error","code":"LIVE_PLAYBACK_HELPER"}'); exit 2 }`;
}
