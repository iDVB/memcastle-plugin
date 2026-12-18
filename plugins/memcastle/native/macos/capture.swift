// mc-capture: record a meeting's two sides on macOS with no third-party app. Kept as small as possible:
// only what Node cannot do (tap the computer's sound, open the microphone); `memcastle` does everything else.
//
//   mc-capture [--call <out.aac>] [--mic <out.aac>] [--app <bundle id>] [--pid <n>] [--seconds <n>] [--stdin]
//
// --call   the computer's sound (the call), through a Core Audio process tap (macOS 14.2+): all of it, or with
//          --app only that app's (e.g. us.zoom.xos), or with --pid only that process's (tests).
// --mic    the default microphone.
// --stdin  stop when standard input closes (the CLI holds a pipe open, so the helper never outlives it).
// Each side is written as AAC in ADTS as it records, so `memcastle` follows the files and streams them.
// Events go to standard error, one JSON object per line: started, silent (nothing heard in the first 10 s:
// usually a missing permission), stopped.
import AVFoundation
import CoreAudio
import Foundation

func fail(_ msg: String) -> Never {
  event(["ev": "error", "message": msg])
  exit(1)
}

func check(_ status: OSStatus, _ what: String) {
  if status != noErr { fail("\(what) failed (\(status))") }
}

// ---------- AAC in ADTS ----------

final class AdtsWriter {
  let file: FileHandle
  let rate: Double
  let pcm: AVAudioFormat
  let aac: AVAudioFormat
  let converter: AVAudioConverter
  var pending: [Float] = []
  var packets = 0
  let lock = NSLock()
  let side: String
  var heard = 0
  var peak: Float = 0
  var told = false
  // The side stays on the wall clock: sound that stops arriving for a moment (the output device switched, the
  // microphone changed) is filled with silence, so the two sides keep lining up. A long gap (the Mac slept) is the
  // same on both sides: it is left out and reported.
  var clockStart: Date?
  var written = 0
  static let fillMax = 120.0

  init(path: String, rate: Double, side: String) {
    self.side = side
    FileManager.default.createFile(atPath: path, contents: nil, attributes: [.posixPermissions: 0o600])
    guard let f = FileHandle(forWritingAtPath: path) else { fail("cannot write \(path)") }
    file = f
    self.rate = rate
    pcm = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: 1, interleaved: false)!
    var asbd = AudioStreamBasicDescription(
      mSampleRate: rate, mFormatID: kAudioFormatMPEG4AAC, mFormatFlags: 0, mBytesPerPacket: 0, mFramesPerPacket: 1024,
      mBytesPerFrame: 0, mChannelsPerFrame: 1, mBitsPerChannel: 0, mReserved: 0)
    aac = AVAudioFormat(streamDescription: &asbd)!
    guard let c = AVAudioConverter(from: pcm, to: aac) else { fail("no AAC encoder for \(rate) Hz") }
    c.bitRate = 64_000
    converter = c
  }

  /// Mono samples, any count; encoded 1024 at a time.
  func push(_ samples: [Float]) {
    lock.lock()
    defer { lock.unlock() }
    let now = Date()
    if let c = clockStart {
      let behind = Int(now.timeIntervalSince(c) * rate) - written - samples.count
      if Double(behind) > rate * 0.5 {
        if Double(behind) <= rate * Self.fillMax {
          pending.append(contentsOf: [Float](repeating: 0, count: behind))
          written += behind
          event(["ev": "gap", "side": side, "seconds": Double(behind) / rate, "filled": true])
        } else {
          clockStart = c.addingTimeInterval(Double(behind) / rate)
          event(["ev": "gap", "side": side, "seconds": Double(behind) / rate, "filled": false])
        }
      }
    } else {
      clockStart = now.addingTimeInterval(-Double(samples.count) / rate)
    }
    written += samples.count
    pending.append(contentsOf: samples)
    if !told {
      for x in samples { peak = max(peak, abs(x)) }
      heard += samples.count
      if Double(heard) >= rate * 10 {
        told = true
        if peak < 1e-6 { event(["ev": "silent", "side": side]) }
      }
    }
    while pending.count >= 1024 {
      encode(Array(pending.prefix(1024)))
      pending.removeFirst(1024)
    }
  }

  private func encode(_ frame: [Float]) {
    let buf = AVAudioPCMBuffer(pcmFormat: pcm, frameCapacity: 1024)!
    buf.frameLength = 1024
    frame.withUnsafeBufferPointer { buf.floatChannelData![0].update(from: $0.baseAddress!, count: 1024) }
    let out = AVAudioCompressedBuffer(format: aac, packetCapacity: 4, maximumPacketSize: converter.maximumOutputPacketSize)
    var given = false
    var err: NSError?
    let status = converter.convert(to: out, error: &err) { _, s in
      if given {
        s.pointee = .noDataNow
        return nil
      }
      given = true
      s.pointee = .haveData
      return buf
    }
    if status == .error { fail("AAC encoding: \(err?.localizedDescription ?? "?")") }
    guard let descs = out.packetDescriptions else { return }
    for i in 0..<Int(out.packetCount) {
      let d = descs[i]
      let payload = Data(bytes: out.data + Int(d.mStartOffset), count: Int(d.mDataByteSize))
      file.write(adtsHeader(payload.count) + payload)
      packets += 1
    }
  }

  private func adtsHeader(_ payload: Int) -> Data {
    let rates: [Double] = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000]
    let fi = UInt8(rates.firstIndex(of: rate) ?? 3)
    let len = payload + 7
    let profile: UInt8 = 1  // AAC LC
    let ch: UInt8 = 1
    return Data([
      0xFF, 0xF1,
      (profile << 6) | (fi << 2) | (ch >> 2),
      ((ch & 3) << 6) | UInt8((len >> 11) & 0x3),
      UInt8((len >> 3) & 0xFF),
      UInt8((len & 7) << 5) | 0x1F,
      0xFC,
    ])
  }

  /// The last samples, padded to a whole frame, then the file is closed.
  func close() {
    lock.lock()
    defer { lock.unlock() }
    if !pending.isEmpty {
      encode(pending + [Float](repeating: 0, count: 1024 - pending.count))
      pending = []
    }
    try? file.close()
    event(["ev": "stopped", "side": side, "frames": packets])
  }
}

/// Mono from an AudioBufferList of Float32 (interleaved or one buffer per channel).
func mono(_ list: UnsafePointer<AudioBufferList>, channels: Int) -> [Float] {
  let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: list))
  if abl.count == 1 {
    let b = abl[0]
    guard let p = b.mData?.assumingMemoryBound(to: Float.self) else { return [] }
    let ch = max(1, Int(b.mNumberChannels))
    let frames = Int(b.mDataByteSize) / 4 / ch
    var out = [Float](repeating: 0, count: frames)
    for f in 0..<frames {
      var s: Float = 0
      for c in 0..<ch { s += p[f * ch + c] }
      out[f] = s / Float(ch)
    }
    return out
  }
  let frames = Int(abl[0].mDataByteSize) / 4
  var out = [Float](repeating: 0, count: frames)
  for b in abl {
    guard let p = b.mData?.assumingMemoryBound(to: Float.self) else { continue }
    for f in 0..<frames { out[f] += p[f] }
  }
  let n = Float(abl.count)
  return out.map { $0 / n }
}

// ---------- the call: a process tap ----------

func prop<T>(_ obj: AudioObjectID, _ sel: AudioObjectPropertySelector, _ value: inout T) -> OSStatus {
  var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var size = UInt32(MemoryLayout<T>.size)
  return AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, &value)
}

/// Every process Core Audio knows about.
func processObjects() -> [AudioObjectID] {
  var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyProcessObjectList, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids) == noErr else { return [] }
  return ids
}

func bundleID(_ obj: AudioObjectID) -> String? {
  var ref: Unmanaged<CFString>?
  guard prop(obj, kAudioProcessPropertyBundleID, &ref) == noErr, let s = ref?.takeRetainedValue() else { return nil }
  return s as String
}

final class CallCapture {
  var tap = AudioObjectID(kAudioObjectUnknown)
  var tapUID = ""
  var agg = AudioObjectID(kAudioObjectUnknown)
  var proc: AudioDeviceIOProcID?
  var writer: AdtsWriter?
  var channels = 2
  var lastSound = Date()
  var lastBuild = Date.distantPast
  var timer: DispatchSourceTimer?

  func start(path: String, pid: Int32?, app: String?) {
    let desc: CATapDescription
    if let app {
      let objs = processObjects().filter { bundleID($0) == app }
      if objs.isEmpty { fail("\(app) is not playing or recording any sound yet; start the call first") }
      desc = CATapDescription(stereoMixdownOfProcesses: objs)
    } else if let pid {
      var obj = AudioObjectID(kAudioObjectUnknown)
      var p = pid
      var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyTranslatePIDToProcessObject, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
      var size = UInt32(MemoryLayout<AudioObjectID>.size)
      check(AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, UInt32(MemoryLayout<Int32>.size), &p, &size, &obj), "finding process \(pid)")
      if obj == kAudioObjectUnknown { fail("process \(pid) has no audio") }
      desc = CATapDescription(stereoMixdownOfProcesses: [obj])
    } else {
      desc = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
    }
    desc.uuid = UUID()
    desc.isPrivate = true
    desc.muteBehavior = .unmuted
    check(AudioHardwareCreateProcessTap(desc, &tap), "creating the audio tap (System Audio Recording permission?)")
    tapUID = desc.uuid.uuidString
    var fmt = AudioStreamBasicDescription()
    check(prop(tap, kAudioTapPropertyFormat, &fmt), "reading the tap format")
    channels = Int(fmt.mChannelsPerFrame)
    writer = AdtsWriter(path: path, rate: fmt.mSampleRate, side: "call")
    if let reason = build() { fail(reason) }
    event(["ev": "started", "side": "call", "rate": Int(fmt.mSampleRate), "only": app ?? pid.map { String($0) } ?? "all"])

    // The output device changed (headphones in or out), or the sound stopped arriving (a device went away, the Mac
    // woke up): build the capture device again on the current output. The tap and the file stay the same.
    var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultOutputDevice, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, .main) { [weak self] _, _ in self?.rebuild("output device changed") }
    let t = DispatchSource.makeTimerSource(queue: .main)
    t.schedule(deadline: .now() + 1, repeating: 1)
    t.setEventHandler { [weak self] in
      guard let self else { return }
      if Date().timeIntervalSince(self.lastSound) > 2 { self.rebuild("no sound for 2 s") }
    }
    t.resume()
    timer = t
  }

  /// The aggregate device on the current default output, reading the tap. nil, or why it failed.
  private func build() -> String? {
    var out = AudioObjectID(kAudioObjectUnknown)
    guard prop(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultSystemOutputDevice, &out) == noErr else { return "finding the output device" }
    var uidRef: Unmanaged<CFString>?
    guard prop(out, kAudioDevicePropertyDeviceUID, &uidRef) == noErr, let uid = uidRef?.takeRetainedValue() else { return "reading the output device" }
    let dict: [String: Any] = [
      kAudioAggregateDeviceNameKey: "Memcastle capture",
      kAudioAggregateDeviceUIDKey: UUID().uuidString,
      kAudioAggregateDeviceMainSubDeviceKey: uid as String,
      kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceIsStackedKey: false,
      kAudioAggregateDeviceTapAutoStartKey: true,
      kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: uid as String]],
      kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: tapUID]],
    ]
    guard AudioHardwareCreateAggregateDevice(dict as CFDictionary, &agg) == noErr else { return "creating the capture device" }
    guard let w = writer else { return "no file" }
    let ch = channels
    guard AudioDeviceCreateIOProcIDWithBlock(&proc, agg, nil, { [weak self] _, input, _, _, _ in
      self?.lastSound = Date()
      w.push(mono(input, channels: ch))
    }) == noErr, AudioDeviceStart(agg, proc) == noErr else { return "starting the capture" }
    lastSound = Date()
    lastBuild = Date()
    return nil
  }

  private func teardown() {
    if let proc {
      AudioDeviceStop(agg, proc)
      AudioDeviceDestroyIOProcID(agg, proc)
    }
    proc = nil
    if agg != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(agg) }
    agg = AudioObjectID(kAudioObjectUnknown)
  }

  func rebuild(_ why: String) {
    if Date().timeIntervalSince(lastBuild) < 2 { return }
    teardown()
    let err = build()
    lastBuild = Date()
    event(["ev": "rebuilt", "side": "call", "why": why, "ok": err == nil])
  }

  func stop() {
    timer?.cancel()
    teardown()
    if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
    writer?.close()
  }
}

// ---------- the microphone ----------

final class MicCapture {
  var engine = AVAudioEngine()
  var writer: AdtsWriter?
  var observer: NSObjectProtocol?
  let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 48000, channels: 1, interleaved: false)!

  func start(path: String) {
    writer = AdtsWriter(path: path, rate: 48000, side: "mic")
    if let reason = run() { fail(reason) }
    event(["ev": "started", "side": "mic", "rate": 48000])
  }

  /// The input through a mixer, so the file stays 48 kHz mono whichever microphone is in use. nil, or why it failed.
  private func run() -> String? {
    let input = engine.inputNode
    let hw = input.outputFormat(forBus: 0)
    if hw.sampleRate == 0 { return "no microphone (or no Microphone permission)" }
    let mixer = AVAudioMixerNode()
    engine.attach(mixer)
    engine.connect(input, to: mixer, format: hw)
    guard let w = writer else { return "no file" }
    mixer.installTap(onBus: 0, bufferSize: 4096, format: format) { buf, _ in
      w.push(mono(buf.audioBufferList, channels: 1))
    }
    do { try engine.start() } catch { return "starting the microphone: \(error.localizedDescription)" }
    // Another microphone (headset in or out) or the Mac waking up: start again on the current input.
    observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
      self?.restart()
    }
    return nil
  }

  private func restart() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    engine.stop()
    engine = AVAudioEngine()
    let err = run()
    event(["ev": "rebuilt", "side": "mic", "why": "input changed", "ok": err == nil])
  }

  func stop() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    engine.stop()
    writer?.close()
  }
}

func event(_ fields: [String: Any]) {
  guard let d = try? JSONSerialization.data(withJSONObject: fields, options: [.sortedKeys]) else { return }
  FileHandle.standardError.write(d + Data([0x0A]))
}

// ---------- main ----------

var args = Array(CommandLine.arguments.dropFirst())
func take(_ flag: String) -> String? {
  guard let i = args.firstIndex(of: flag), i + 1 < args.count else { return nil }
  let v = args[i + 1]
  args.removeSubrange(i...(i + 1))
  return v
}
let callPath = take("--call")
let micPath = take("--mic")
let pid = take("--pid").flatMap { Int32($0) }
let app = take("--app")
let watchStdin = args.contains("--stdin")
args.removeAll { $0 == "--stdin" }
let seconds = take("--seconds").flatMap { Double($0) }
if !args.isEmpty || (callPath == nil && micPath == nil) { fail("usage: mc-capture [--call <out.aac>] [--mic <out.aac>] [--app <bundle id>] [--pid <n>] [--seconds <n>] [--stdin]") }

let call = callPath.map { p -> CallCapture in let c = CallCapture(); c.start(path: p, pid: pid, app: app); return c }
let mic = micPath.map { p -> MicCapture in let m = MicCapture(); m.start(path: p); return m }

func finish() -> Never {
  call?.stop()
  mic?.stop()
  exit(0)
}
signal(SIGINT, SIG_IGN)
signal(SIGTERM, SIG_IGN)
let sources = [SIGINT, SIGTERM].map { s -> DispatchSourceSignal in
  let src = DispatchSource.makeSignalSource(signal: s, queue: .main)
  src.setEventHandler { finish() }
  src.resume()
  return src
}
if watchStdin {
  FileHandle.standardInput.readabilityHandler = { h in
    if h.availableData.isEmpty { DispatchQueue.main.async { finish() } }
  }
}
if let seconds { DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { finish() } }
dispatchMain()
