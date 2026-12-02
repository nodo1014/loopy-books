import Foundation
import AVFoundation
import VideoToolbox
import AudioToolbox
import AudioUnit
import CoreMedia
import ReplayKit
import ExpoModulesCore

public class AppleMediaConverterModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppleMediaConverter")

    // ─────────────────────────────────────────────────────────────
    // 1. 미디어 포맷 및 코덱 상세 검사 (하드웨어 지원 여부 판별)
    // ─────────────────────────────────────────────────────────────
    AsyncFunction("inspectMediaAsync") { (fileUri: String) -> [String: Any] in
      guard let url = resolveFileUrl(fileUri) else {
        return [
          "success": false,
          "error": "유효하지 않은 파일 경로입니다: \(fileUri)",
          "isPlayable": false,
          "canRemux": false,
          "hasVideo": false,
          "hasAudio": false
        ]
      }

      let asset = AVURLAsset(url: url)
      let videoTracks = asset.tracks(withMediaType: .video)
      let audioTracks = asset.tracks(withMediaType: .audio)

      let hasVideo = !videoTracks.isEmpty
      let hasAudio = !audioTracks.isEmpty
      let isPlayable = asset.isPlayable

      var videoCodec = "none"
      var width: CGFloat = 0
      var height: CGFloat = 0
      var frameRate: Float = 0

      if let vTrack = videoTracks.first {
        let size = vTrack.naturalSize.applying(vTrack.preferredTransform)
        width = abs(size.width)
        height = abs(size.height)
        frameRate = vTrack.nominalFrameRate

        let descriptions = vTrack.formatDescriptions as? [CMFormatDescription]
        if let desc = descriptions?.first {
          let mediaSubtype = CMFormatDescriptionGetMediaSubType(desc)
          videoCodec = fourCCToString(mediaSubtype)
        }
      }

      var audioCodec = "none"
      var sampleRate: Double = 0
      var channels: Int = 0
      var bitrate: Int = 0
      var bitDepth: Int = 0

      if let aTrack = audioTracks.first {
        let descriptions = aTrack.formatDescriptions as? [CMFormatDescription]
        if let desc = descriptions?.first {
          let mediaSubtype = CMFormatDescriptionGetMediaSubType(desc)
          audioCodec = fourCCToString(mediaSubtype)
          if let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(desc)?.pointee {
            sampleRate = asbd.mSampleRate
            channels = Int(asbd.mChannelsPerFrame)
            bitDepth = Int(asbd.mBitsPerChannel)
          }
        }
        let estRate = aTrack.estimatedDataRate
        if estRate > 0 {
          bitrate = Int(estRate)
        }
      }

      let duration = CMTimeGetSeconds(asset.duration)
      if bitrate == 0, !duration.isNaN, duration > 0, let fileAttrs = try? FileManager.default.attributesOfItem(atPath: url.path), let fileSize = fileAttrs[.size] as? Int64 {
        bitrate = Int((Double(fileSize) * 8.0) / duration)
      }

      // 비디오툴박스 Passthrough 리먹스 지원 여부 판별
      var canRemux = false
      if hasVideo {
        let compatiblePresets = AVAssetExportSession.exportPresets(compatibleWith: asset)
        canRemux = compatiblePresets.contains(AVAssetExportPresetPassthrough)
      }

      return [
        "success": true,
        "isPlayable": isPlayable,
        "canRemux": canRemux,
        "hasVideo": hasVideo,
        "hasAudio": hasAudio,
        "videoCodec": videoCodec,
        "audioCodec": audioCodec,
        "duration": duration.isNaN ? 0 : duration,
        "width": width,
        "height": height,
        "frameRate": frameRate,
        "sampleRate": sampleRate,
        "channels": channels,
        "bitrate": bitrate,
        "bitDepth": bitDepth
      ]
    }

    // ─────────────────────────────────────────────────────────────
    // 2. 비디오툴박스 초고속 리먹스 (Passthrough: 재인코딩 0%, 100% 하드웨어)
    // ─────────────────────────────────────────────────────────────
    AsyncFunction("remuxToMp4Async") { (inputUri: String, outputFileName: String?, promise: Promise) in
      guard let inUrl = resolveFileUrl(inputUri) else {
        promise.resolve([
          "success": false,
          "error": "유효하지 않은 입력 파일 경로입니다: \(inputUri)"
        ])
        return
      }

      let asset = AVURLAsset(url: inUrl)
      guard let exportSession = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetPassthrough) else {
        promise.resolve([
          "success": false,
          "error": "비디오툴박스 Passthrough 세션을 생성할 수 없습니다. (지원하지 않는 코덱)"
        ])
        return
      }

      let supportedTypes = exportSession.supportedFileTypes
      let targetType: AVFileType = supportedTypes.contains(.mp4) ? .mp4 : (supportedTypes.contains(.mov) ? .mov : supportedTypes.first ?? .mp4)

      let ext = targetType == .mp4 ? "mp4" : "mov"
      let defaultName = inUrl.deletingPathExtension().lastPathComponent + "_remuxed.\(ext)"
      let outName = outputFileName ?? defaultName
      let outUrl = getOutputDirectory().appendingPathComponent(outName)

      // 기존 파일 정리
      try? FileManager.default.removeItem(at: outUrl)

      exportSession.outputURL = outUrl
      exportSession.outputFileType = targetType
      exportSession.shouldOptimizeForNetworkUse = true

      exportSession.exportAsynchronously {
        DispatchQueue.main.async {
          switch exportSession.status {
          case .completed:
            let fileSize = (try? FileManager.default.attributesOfItem(atPath: outUrl.path)[.size] as? Int64) ?? 0
            let duration = CMTimeGetSeconds(asset.duration)
            promise.resolve([
              "success": true,
              "outputUri": outUrl.absoluteString,
              "filePath": outUrl.path,
              "fileName": outName,
              "fileSize": fileSize,
              "duration": duration.isNaN ? 0 : duration,
              "format": ext
            ])
          case .failed:
            let errDesc = exportSession.error?.localizedDescription ?? "알 수 없는 리먹스 오류"
            promise.resolve([
              "success": false,
              "error": "리먹스 실패: \(errDesc)"
            ])
          case .cancelled:
            promise.resolve([
              "success": false,
              "error": "리먹스가 취소되었습니다."
            ])
          default:
            promise.resolve([
              "success": false,
              "error": "리먹스 미완료 (상태: \(exportSession.status.rawValue))"
            ])
          }
        }
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 3. 미지원/재생불가 미디어 초고속 128k 음원 추출 (M4A / MP3 호환)
    // ─────────────────────────────────────────────────────────────
    AsyncFunction("extractAudio128kAsync") { (inputUri: String, outputFileName: String?, targetFormat: String?, promise: Promise) in
      guard let inUrl = resolveFileUrl(inputUri) else {
        promise.resolve([
          "success": false,
          "error": "유효하지 않은 입력 파일 경로입니다: \(inputUri)"
        ])
        return
      }

      let asset = AVURLAsset(url: inUrl)
      let audioTracks = asset.tracks(withMediaType: .audio)
      guard !audioTracks.isEmpty else {
        promise.resolve([
          "success": false,
          "error": "해당 미디어 파일에 오디오 트랙이 존재하지 않습니다."
        ])
        return
      }

      guard let exportSession = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else {
        promise.resolve([
          "success": false,
          "error": "오디오 추출 세션(AVAssetExportPresetAppleM4A)을 생성할 수 없습니다."
        ])
        return
      }

      let ext = (targetFormat?.lowercased() == "mp3") ? "mp3" : "m4a"
      let defaultName = inUrl.deletingPathExtension().lastPathComponent + "_128k.\(ext)"
      let outName = outputFileName ?? defaultName
      let outUrl = getOutputDirectory().appendingPathComponent(outName)

      // 기존 파일 정리
      try? FileManager.default.removeItem(at: outUrl)

      exportSession.outputURL = outUrl
      exportSession.outputFileType = .m4a

      exportSession.exportAsynchronously {
        DispatchQueue.main.async {
          switch exportSession.status {
          case .completed:
            let fileSize = (try? FileManager.default.attributesOfItem(atPath: outUrl.path)[.size] as? Int64) ?? 0
            let duration = CMTimeGetSeconds(asset.duration)
            promise.resolve([
              "success": true,
              "outputUri": outUrl.absoluteString,
              "filePath": outUrl.path,
              "fileName": outName,
              "fileSize": fileSize,
              "duration": duration.isNaN ? 0 : duration,
              "format": ext,
              "bitrate": "128k"
            ])
          case .failed:
            let errDesc = exportSession.error?.localizedDescription ?? "음원 추출 오류"
            promise.resolve([
              "success": false,
              "error": "음원 추출 실패: \(errDesc)"
            ])
          case .cancelled:
            promise.resolve([
              "success": false,
              "error": "음원 추출이 취소되었습니다."
            ])
          default:
            promise.resolve([
              "success": false,
              "error": "음원 추출 미완료 (상태: \(exportSession.status.rawValue))"
            ])
          }
        }
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 4. ⭐️ 오디오 음량 보정 + 선명도 향상 (마이크 녹음 후처리)
    //    - 저역 럼블 컷 → 프레즌스(3kHz) 부스트 → 컴프레서로 피크 보호 → 마스터 게인(+dB)
    //    - AVAudioEngine 오프라인 렌더링 후 AAC(m4a)로 저장
    //    - 아이폰에서 수음된 작고 먹먹한 녹음을 실제 재생 음량에 가깝고 맑게 보정
    // ─────────────────────────────────────────────────────────────
    AsyncFunction("boostAudioAsync") { (inputUri: String, outputFileName: String?, gainDb: Double?, promise: Promise) in
      guard let inUrl = resolveFileUrl(inputUri) else {
        promise.resolve([
          "success": false,
          "error": "유효하지 않은 입력 파일 경로입니다: \(inputUri)"
        ])
        return
      }

      let file: AVAudioFile
      do {
        file = try AVAudioFile(forReading: inUrl)
      } catch {
        promise.resolve([
          "success": false,
          "error": "오디오 파일을 열 수 없습니다: \(error.localizedDescription)"
        ])
        return
      }

      let format = file.processingFormat
      guard format.sampleRate > 0, format.channelCount > 0, file.length > 0 else {
        promise.resolve([
          "success": false,
          "error": "오디오 트랙이 없거나 비어 있는 파일입니다."
        ])
        return
      }

      let outName = outputFileName ?? (inUrl.deletingPathExtension().lastPathComponent + "_boosted.m4a")
      let outUrl = getOutputDirectory().appendingPathComponent(outName)
      try? FileManager.default.removeItem(at: outUrl)

      let engine = AVAudioEngine()
      let player = AVAudioPlayerNode()
      let eq = AVAudioUnitEQ(numberOfBands: 2)
      // ⭐️ iOS SDK에는 DynamicsProcessor 전용 클래스가 없음(AVAudioUnit 하위 클래스 목록에 부재).
      // 공식 방식: AVAudioUnitEffect + AU DynamicsProcessor 서브타입('dcmp') 조합.
      let dynamicsDesc = AudioComponentDescription(
        componentType: kAudioUnitType_Effect,
        componentSubType: kAudioUnitSubType_DynamicsProcessor,
        componentManufacturer: kAudioUnitManufacturer_Apple,
        componentFlags: 0,
        componentFlagsMask: 0
      )
      let dynamics = AVAudioUnitEffect(audioComponentDescription: dynamicsDesc)

      // 1) 저역 럼블 정리 (80Hz 이하 컷) → 음성 맑기
      let lowCut = eq.bands[0]
      lowCut.filterType = .highPass
      lowCut.frequency = 80
      lowCut.bandwidth = 0.5
      lowCut.bypass = false

      // 2) 3kHz 프레즌스 부스트 → 말소리 존재감/선명도
      let presence = eq.bands[1]
      presence.filterType = .highShelf
      presence.frequency = 3000
      presence.gain = 2.5
      presence.bandwidth = 1.0
      presence.bypass = false

      // 3) 컴프레서 파라미터는 AU가 연결(로드)된 후 아래에서 적용합니다.

      engine.attach(player)
      engine.attach(eq)
      engine.attach(dynamics)
      engine.connect(player, to: eq, format: format)
      engine.connect(eq, to: dynamics, format: format)
      engine.connect(dynamics, to: engine.mainMixerNode, format: format)

      // 3) 컴프레서로 피크를 눌러 게인을 올려도 찢어지지 않게 + 마스터 게인(+dB)
      //    (kDynamicsProcessorParam_* - AudioUnitParameters.h, 전역 스코프에 설정)
      let dynamicsUnit = dynamics.audioUnit
      let dpParam: (AudioUnitParameterID, Float) -> Void = { id, value in
        AudioUnitSetParameter(dynamicsUnit, id, kAudioUnitScope_Global, 0, value, 0)
      }
      dpParam(kDynamicsProcessorParam_Threshold, -16)       // Global, dB, -40→20
      dpParam(kDynamicsProcessorParam_HeadRoom, 6)          // Global, dB, 0.1→40 (낮을수록 강한 압축)
      dpParam(kDynamicsProcessorParam_ExpansionRatio, 1.0)  // Global, rate, 1→50
      dpParam(kDynamicsProcessorParam_AttackTime, 0.005)    // Global, secs, 0.0001→0.2
      dpParam(kDynamicsProcessorParam_ReleaseTime, 0.08)    // Global, secs, 0.01→3
      dpParam(kDynamicsProcessorParam_OverallGain, Float(gainDb ?? 4.0)) // Global, dB, -40→40

      do {
        try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
      } catch {
        promise.resolve([
          "success": false,
          "error": "오프라인 오디오 렌더링을 시작할 수 없습니다: \(error.localizedDescription)"
        ])
        return
      }

      let outputSettings: [String: Any] = [
        AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVSampleRateKey: format.sampleRate,
        AVNumberOfChannelsKey: format.channelCount,
        AVEncoderBitRateKey: 128000
      ]

      do {
        let outputFile = try AVAudioFile(
          forWriting: outUrl,
          settings: outputSettings,
          commonFormat: .pcmFormatFloat32,
          interleaved: false
        )
        guard let renderBuffer = AVAudioPCMBuffer(
          pcmFormat: engine.manualRenderingFormat,
          frameCapacity: engine.manualRenderingMaximumFrameCount
        ) else {
          promise.resolve(["success": false, "error": "렌더링 버퍼를 생성할 수 없습니다."])
          return
        }

        player.scheduleFile(file, at: nil, completionHandler: nil)
        try engine.start()
        player.play()

        let totalFrames = file.length
        var renderedFrames: AVAudioFramePosition = 0
        var idleTries = 0

        while renderedFrames < totalFrames {
          let remaining = totalFrames - renderedFrames
          let framesToRender = AVAudioFrameCount(
            min(AVAudioFramePosition(engine.manualRenderingMaximumFrameCount), remaining)
          )
          let status = try engine.renderOffline(framesToRender, to: renderBuffer)

          switch status {
          case .success:
            if renderBuffer.frameLength > 0 {
              try outputFile.write(from: renderBuffer)
              renderedFrames += AVAudioFramePosition(renderBuffer.frameLength)
            }
            idleTries = 0
          case .insufficientDataFromInputNode, .cannotDoInCurrentContext:
            idleTries += 1
            if idleTries > 500 {
              throw NSError(
                domain: "AppleMediaConverter",
                code: -2,
                userInfo: [NSLocalizedDescriptionKey: "오디오 데이터를 충분히 읽지 못했습니다."]
              )
            }
          case .error:
            throw NSError(
              domain: "AppleMediaConverter",
              code: -1,
              userInfo: [NSLocalizedDescriptionKey: "오디오 렌더링에 실패했습니다."]
            )
          @unknown default:
            break
          }
        }

        engine.stop()
        player.stop()

        let fileSize = (try? FileManager.default.attributesOfItem(atPath: outUrl.path)[.size] as? Int64) ?? 0
        let duration = CMTimeGetSeconds(AVURLAsset(url: outUrl).duration)
        promise.resolve([
          "success": true,
          "outputUri": outUrl.absoluteString,
          "filePath": outUrl.path,
          "fileName": outName,
          "fileSize": fileSize,
          "duration": duration.isNaN ? 0 : duration,
          "gainDb": gainDb ?? 4.0
        ])
      } catch {
        engine.stop()
        player.stop()
        try? FileManager.default.removeItem(at: outUrl)
        promise.resolve([
          "success": false,
          "error": "음량 보정 실패: \(error.localizedDescription)"
        ])
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 5. 오디오 태그 메타데이터 & 앨범아트 & 가사 고속 추출
    // ─────────────────────────────────────────────────────────────
    AsyncFunction("extractAudioMetadataAsync") { (fileUri: String, promise: Promise) in
      guard let url = self.resolveFileUrl(fileUri) else {
        promise.resolve([
          "success": false,
          "error": "유효하지 않은 파일 경로입니다: \(fileUri)"
        ])
        return
      }

      Task.detached {
        let asset = AVURLAsset(url: url)

        // ⭐️ iOS 15+ 비동기 키 로딩 (commonMetadata, metadata, availableMetadataFormats, tracks, duration)
        if #available(iOS 15.0, *) {
          _ = try? await asset.load(.commonMetadata)
          _ = try? await asset.load(.availableMetadataFormats)
          _ = try? await asset.load(.tracks)
          _ = try? await asset.load(.duration)
        }

        var title = ""
        var artist = ""
        var album = ""
        var artworkUri = ""
        var lyrics = ""

        // 1. asset.lyrics (QuickTime / iTunes / MP4 ©lyr)
        if let directLyrics = asset.lyrics, !directLyrics.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          lyrics = directLyrics.trimmingCharacters(in: .whitespacesAndNewlines)
        }

        // 2. commonMetadata 탐색 (Title, Artist, Album, Artwork)
        for item in asset.commonMetadata {
          guard let key = item.commonKey else { continue }
          switch key {
          case .commonKeyTitle:
            if let str = item.stringValue, !str.isEmpty { title = str }
          case .commonKeyArtist:
            if let str = item.stringValue, !str.isEmpty { artist = str }
          case .commonKeyAlbumName:
            if let str = item.stringValue, !str.isEmpty { album = str }
          case .commonKeyArtwork:
            if artworkUri.isEmpty, let data = self.extractArtworkData(from: item) {
              if let saved = self.saveArtworkData(data, for: url) {
                artworkUri = saved
              }
            }
          default:
            break
          }
        }

        // 3. ID3 Metadata 탐색 (MP3: USLT 가사, APIC 앨범아트, TIT2, TPE1)
        let id3Items = asset.metadata(forFormat: .id3Metadata)
        for item in id3Items {
          let idStr = item.identifier?.rawValue ?? ""
          let keyStr = (item.key as? String) ?? ""

          if title.isEmpty && (idStr.contains("TIT2") || keyStr == "TIT2") {
            title = item.stringValue ?? title
          }
          if artist.isEmpty && (idStr.contains("TPE1") || keyStr == "TPE1") {
            artist = item.stringValue ?? artist
          }
          if album.isEmpty && (idStr.contains("TALB") || keyStr == "TALB") {
            album = item.stringValue ?? album
          }
          if lyrics.isEmpty && (idStr.contains("USLT") || idStr.contains("SYLT") || keyStr.contains("USLT") || keyStr.lowercased().contains("lyrics")) {
            if let str = item.stringValue, !str.isEmpty {
              lyrics = str
            }
          }
          if artworkUri.isEmpty && (idStr.contains("APIC") || keyStr == "APIC" || keyStr.contains("PIC")) {
            if let data = self.extractArtworkData(from: item) {
              if let saved = self.saveArtworkData(data, for: url) {
                artworkUri = saved
              }
            }
          }
        }

        // 4. iTunes Metadata 탐색 (MP4 / M4A: ©lyr, covr, ©nam, ©ART)
        let itunesItems = asset.metadata(forFormat: .iTunesMetadata)
        for item in itunesItems {
          let keyStr = (item.key as? String) ?? ""
          if title.isEmpty && keyStr == "©nam" {
            title = item.stringValue ?? title
          }
          if artist.isEmpty && keyStr == "©ART" {
            artist = item.stringValue ?? artist
          }
          if album.isEmpty && keyStr == "©alb" {
            album = item.stringValue ?? album
          }
          if lyrics.isEmpty && keyStr == "©lyr" {
            lyrics = item.stringValue ?? lyrics
          }
          if artworkUri.isEmpty && (keyStr == "covr" || (item.identifier?.rawValue ?? "").contains("covr")) {
            if let data = self.extractArtworkData(from: item) {
              if let saved = self.saveArtworkData(data, for: url) {
                artworkUri = saved
              }
            }
          }
        }

        // 5. 전체 metadata 컬렉션 재탐색 (미분류 포맷의 APIC, covr, artwork)
        if artworkUri.isEmpty {
          for item in asset.metadata {
            let keyStr = (item.key as? String) ?? ""
            let idStr = item.identifier?.rawValue ?? ""
            if item.commonKey == .commonKeyArtwork || keyStr == "APIC" || idStr.contains("APIC") || keyStr == "covr" || idStr.contains("covr") {
              if let data = self.extractArtworkData(from: item) {
                if let saved = self.saveArtworkData(data, for: url) {
                  artworkUri = saved
                  break
                }
              }
            }
          }
        }

        // 6. ⭐️ MP3 ID3v2 APIC 바이너리 직접 추출 폴백 (AVFoundation이 프레임을 놓친 경우)
        if artworkUri.isEmpty {
          if let directData = self.extractID3ArtworkDirectly(from: url) {
            if let saved = self.saveArtworkData(directData, for: url) {
              artworkUri = saved
            }
          }
        }

        // 7. 오디오 코덱 및 음향 스펙 추출 (Format, SampleRate, Channels, Bitrate, BitDepth)
        var audioCodec = "none"
        var sampleRate: Double = 0
        var channels: Int = 0
        var bitrate: Int = 0
        var bitDepth: Int = 0

        let aTracks = asset.tracks(withMediaType: .audio)
        if let aTrack = aTracks.first {
          let descriptions = aTrack.formatDescriptions as? [CMFormatDescription]
          if let desc = descriptions?.first {
            let mediaSubtype = CMFormatDescriptionGetMediaSubType(desc)
            audioCodec = self.fourCCToString(mediaSubtype)
            if let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(desc)?.pointee {
              sampleRate = asbd.mSampleRate
              channels = Int(asbd.mChannelsPerFrame)
              bitDepth = Int(asbd.mBitsPerChannel)
            }
          }
          let estRate = aTrack.estimatedDataRate
          if estRate > 0 {
            bitrate = Int(estRate)
          }
        }

        let dur = CMTimeGetSeconds(asset.duration)
        if bitrate == 0, !dur.isNaN, dur > 0, let fileAttrs = try? FileManager.default.attributesOfItem(atPath: url.path), let fileSize = fileAttrs[.size] as? Int64 {
          bitrate = Int((Double(fileSize) * 8.0) / dur)
        }

        promise.resolve([
          "success": true,
          "title": title,
          "artist": artist,
          "album": album,
          "artworkUri": artworkUri,
          "lyrics": lyrics,
          "audioCodec": audioCodec,
          "sampleRate": sampleRate,
          "channels": channels,
          "bitrate": bitrate,
          "bitDepth": bitDepth
        ])
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 7. ⭐️ iOS ReplayKit 시스템 화면 방송/공유 피커 트리거 (xpeater 방식)
    // ─────────────────────────────────────────────────────────────
    AsyncFunction("triggerSystemBroadcastPickerAsync") { (preferredExtension: String?, promise: Promise) in
      #if os(iOS)
      DispatchQueue.main.async {
        guard let windowScene = UIApplication.shared.connectedScenes.first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene,
              let window = windowScene.windows.first(where: { $0.isKeyWindow }) ?? windowScene.windows.first else {
          promise.resolve(["success": false, "error": "활성 윈도우를 찾을 수 없습니다."])
          return
        }

        let pickerView = RPSystemBroadcastPickerView(frame: CGRect(x: 0, y: 0, width: 44, height: 44))
        pickerView.preferredExtension = preferredExtension
        pickerView.showsMicrophoneButton = false
        pickerView.alpha = 0.02
        pickerView.isHidden = false
        window.addSubview(pickerView)

        func findButton(in view: UIView) -> UIButton? {
          if let button = view as? UIButton { return button }
          for subview in view.subviews {
            if let found = findButton(in: subview) { return found }
          }
          return nil
        }

        if let button = findButton(in: pickerView) {
          button.sendActions(for: .allTouchEvents)
          button.sendActions(for: .touchUpInside)
          DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
            pickerView.removeFromSuperview()
          }
          promise.resolve(["success": true])
        } else {
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            pickerView.removeFromSuperview()
          }
          promise.resolve(["success": false, "error": "방송 피커 버튼을 찾을 수 없습니다."])
        }
      }
      #else
      promise.resolve(["success": false, "error": "iOS에서만 지원됩니다."])
      #endif
    }

    // ─────────────────────────────────────────────────────────────
    // 8. ⭐️ ReplayKit 인앱 순수 디지털 오디오 직결 녹음 (AAC 256kbps)
    // ─────────────────────────────────────────────────────────────
    AsyncFunction("startInAppAudioRecordingAsync") { (destinationUri: String?, promise: Promise) in
      #if os(iOS)
      InAppAudioRecorder.shared.startRecording(destinationPath: destinationUri) { result in
        promise.resolve(result)
      }
      #else
      promise.resolve(["success": false, "error": "iOS에서만 지원됩니다."])
      #endif
    }

    AsyncFunction("stopInAppAudioRecordingAsync") { (discard: Bool?, promise: Promise) in
      #if os(iOS)
      InAppAudioRecorder.shared.stopRecording(discard: discard ?? false) { result in
        promise.resolve(result)
      }
      #else
      promise.resolve(["success": false, "error": "iOS에서만 지원됩니다."])
      #endif
    }

    AsyncFunction("cancelInAppAudioRecordingAsync") { (promise: Promise) in
      #if os(iOS)
      InAppAudioRecorder.shared.stopRecording(discard: true) { result in
        promise.resolve(result)
      }
      #else
      promise.resolve(["success": false, "error": "iOS에서만 지원됩니다."])
      #endif
    }

    Function("isInAppAudioRecordingActive") { () -> Bool in
      #if os(iOS)
      return InAppAudioRecorder.shared.isCurrentlyRecording()
      #else
      return false
      #endif
    }

    AsyncFunction("testInAppAudioCaptureAsync") { (durationSeconds: Double, promise: Promise) in
      #if os(iOS)
      InAppAudioRecorder.shared.runPocTest(durationSeconds: durationSeconds > 0 ? durationSeconds : 5.0) { result in
        promise.resolve(result)
      }
      #else
      promise.resolve(["success": false, "error": "iOS에서만 지원됩니다."])
      #endif
    }
  }

  // ── Helper: AVMetadataItem에서 앨범아트 Data 안전 추출 (Data, NSDictionary, extraAttributes) ──
  private func extractArtworkData(from item: AVMetadataItem) -> Data? {
    if let data = item.dataValue, !data.isEmpty {
      return data
    }
    if let data = item.value as? Data, !data.isEmpty {
      return data
    }
    if let dict = item.value as? [String: Any], let data = dict["data"] as? Data, !data.isEmpty {
      return data
    }
    if let dict = item.value as? NSDictionary, let data = dict["data"] as? Data, !data.isEmpty {
      return data
    }
    if let extra = item.extraAttributes, let data = extra[AVMetadataExtraAttributeKey(rawValue: "data")] as? Data, !data.isEmpty {
      return data
    }
    return nil
  }

  // ── Helper: 앨범아트 파일 저장 (.jpg / .png 확장자 자동 감지) ──
  private func saveArtworkData(_ data: Data, for url: URL) -> String? {
    if data.isEmpty { return nil }
    let isPng = data.count > 4 && data.starts(with: [0x89, 0x50, 0x4E, 0x47])
    let ext = isPng ? "png" : "jpg"
    let hash = abs(url.path.hashValue)
    let artFilename = "art_\(hash).\(ext)"
    let artDir = self.getArtworkDirectory()
    let artFile = artDir.appendingPathComponent(artFilename)
    if (try? data.write(to: artFile)) != nil {
      return artFile.absoluteString
    }
    return nil
  }

  // ── Helper: MP3 ID3v2 APIC 바이너리 직접 추출 (초고속 폴백) ──
  private func extractID3ArtworkDirectly(from url: URL) -> Data? {
    guard let fileHandle = try? FileHandle(forReadingFrom: url) else { return nil }
    defer { try? fileHandle.close() }

    guard let headerData = try? fileHandle.read(upToCount: 10), headerData.count == 10 else { return nil }
    let headerBytes = [UInt8](headerData)
    guard headerBytes[0] == 0x49, headerBytes[1] == 0x44, headerBytes[2] == 0x33 else { return nil } // "ID3"

    let tagSize = (Int(headerBytes[6] & 0x7F) << 21) |
                  (Int(headerBytes[7] & 0x7F) << 14) |
                  (Int(headerBytes[8] & 0x7F) << 7)  |
                  Int(headerBytes[9] & 0x7F)
    guard tagSize > 0 else { return nil }

    let readSize = min(tagSize, 8 * 1024 * 1024) // 최대 8MB
    guard let tagData = try? fileHandle.read(upToCount: readSize), tagData.count > 30 else { return nil }

    let bytes = [UInt8](tagData)
    var imageStartIndex: Int? = nil
    var isPng = false

    for i in 0..<(bytes.count - 4) {
      if bytes[i] == 0xFF && bytes[i + 1] == 0xD8 && bytes[i + 2] == 0xFF {
        imageStartIndex = i
        isPng = false
        break
      } else if bytes[i] == 0x89 && bytes[i + 1] == 0x50 && bytes[i + 2] == 0x4E && bytes[i + 3] == 0x47 {
        imageStartIndex = i
        isPng = true
        break
      }
    }

    guard let start = imageStartIndex else { return nil }

    if isPng {
      for i in start..<(bytes.count - 8) {
        if bytes[i] == 0x49 && bytes[i + 1] == 0x45 && bytes[i + 2] == 0x4E && bytes[i + 3] == 0x44 {
          let end = min(i + 8, bytes.count)
          return tagData.subdata(in: start..<end)
        }
      }
      return tagData.subdata(in: start..<bytes.count)
    } else {
      for i in (start + 2)..<(bytes.count - 1) {
        if bytes[i] == 0xFF && bytes[i + 1] == 0xD9 {
          let end = i + 2
          return tagData.subdata(in: start..<end)
        }
      }
      return tagData.subdata(in: start..<bytes.count)
    }
  }

  // ── Helper: 앨범아트 캐시 디렉토리 ──
  private func getArtworkDirectory() -> URL {
    let paths = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)
    let dir = paths[0].appendingPathComponent("LoopyArtworks", isDirectory: true)
    if !FileManager.default.fileExists(atPath: dir.path) {
      try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }
    return dir
  }

  // ── Helper: URL 해석 (file://, http://, https:// 및 로컬 절대경로 대응) ──
  private func resolveFileUrl(_ uri: String) -> URL? {
    let trimmed = uri.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty { return nil }

    if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
      if let url = URL(string: trimmed) {
        return url
      }
      if let encoded = trimmed.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
         let url = URL(string: encoded) {
        return url
      }
      return nil
    }

    if trimmed.hasPrefix("file://") {
      let pathPart = String(trimmed.dropFirst(7))
      let decodedPath = pathPart.removingPercentEncoding ?? pathPart
      return URL(fileURLWithPath: decodedPath)
    }

    let decoded = trimmed.removingPercentEncoding ?? trimmed
    let expanded = (decoded as NSString).expandingTildeInPath
    return URL(fileURLWithPath: expanded)
  }

  // ── Helper: FourCC 코덱 코드 문자열 변환 ──
  private func fourCCToString(_ code: FourCharCode) -> String {
    let bytes: [CChar] = [
      CChar((code >> 24) & 0xff),
      CChar((code >> 16) & 0xff),
      CChar((code >> 8) & 0xff),
      CChar(code & 0xff),
      0
    ]
    return String(cString: bytes).trimmingCharacters(in: .whitespacesAndNewlines)
  }

  // ── Helper: 출력 디렉토리 (앱 캐시 디렉토리) ──
  private func getOutputDirectory() -> URL {
    let paths = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)
    let dir = paths[0].appendingPathComponent("AppleMediaConverter", isDirectory: true)
    if !FileManager.default.fileExists(atPath: dir.path) {
      try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }
    return dir
  }
}

// ─────────────────────────────────────────────────────────────
// ⭐️ ReplayKit 인앱 순수 디지털 오디오 캡처 & 직결 녹음 엔진
// - 마이크 비활성화 (.audioMic 무시)
// - 순수 앱 내부 오디오 (.audioApp) 버퍼만 AVAssetWriter(AAC 256kbps)에 직결
// - 사용자 권한 거부 및 백그라운드 전환 예외 안전 처리
// ─────────────────────────────────────────────────────────────
#if os(iOS)
class InAppAudioRecorder {
  static let shared = InAppAudioRecorder()

  private var assetWriter: AVAssetWriter?
  private var audioInput: AVAssetWriterInput?
  private var outputURL: URL?
  private var isRecording = false
  private var isSessionStarted = false
  private var bufferCount = 0
  private var totalAudioBytes = 0
  private var peakAmplitude: Int32 = 0
  private var backgroundObserver: NSObjectProtocol?
  private var stopTimer: DispatchSourceTimer?
  private var recordStartTime: Date?
  private let lock = NSLock()

  private init() {}

  func startRecording(destinationPath: String?, completion: @escaping ([String: Any]) -> Void) {
    lock.lock()
    if isRecording {
      lock.unlock()
      completion(["success": false, "error": "이미 인앱 디지털 녹음이 진행 중입니다."])
      return
    }
    isRecording = true
    isSessionStarted = false
    bufferCount = 0
    totalAudioBytes = 0
    peakAmplitude = 0
    recordStartTime = Date()
    lock.unlock()

    let recorder = RPScreenRecorder.shared()
    guard recorder.isAvailable else {
      self.cleanup()
      completion([
        "success": false,
        "error": "현재 기기에서 ReplayKit 화면 캡처를 사용할 수 없습니다."
      ])
      return
    }

    // 1. 오디오 세션 활성화
    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .defaultToSpeaker])
      try session.setActive(true)
    } catch {
      print("[InAppAudioRecorder] AVAudioSession setup warning: \(error)")
    }

    // 2. 출력 파일 및 AVAssetWriter 초기화
    let targetURL: URL
    if let dest = destinationPath, let resolved = resolveDestUrl(dest) {
      targetURL = resolved
    } else {
      let tempDir = FileManager.default.temporaryDirectory
      targetURL = tempDir.appendingPathComponent("replaykit_rec_\(Int(Date().timeIntervalSince1970)).m4a")
    }

    let parentDir = targetURL.deletingLastPathComponent()
    if !FileManager.default.fileExists(atPath: parentDir.path) {
      try? FileManager.default.createDirectory(at: parentDir, withIntermediateDirectories: true)
    }
    if FileManager.default.fileExists(atPath: targetURL.path) {
      try? FileManager.default.removeItem(at: targetURL)
    }

    do {
      let writer = try AVAssetWriter(outputURL: targetURL, fileType: .m4a)
      let audioSettings: [String: Any] = [
        AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVNumberOfChannelsKey: 2,
        AVSampleRateKey: 44100.0,
        AVEncoderBitRateKey: 256000
      ]

      let input = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
      input.expectsMediaDataInRealTime = true

      if writer.canAdd(input) {
        writer.add(input)
      } else {
        self.cleanup()
        completion([
          "success": false,
          "error": "AVAssetWriter에 오디오 입력을 추가할 수 없습니다."
        ])
        return
      }

      self.assetWriter = writer
      self.audioInput = input
      self.outputURL = targetURL
    } catch {
      self.cleanup()
      completion([
        "success": false,
        "error": "AVAssetWriter 초기화 실패: \(error.localizedDescription)"
      ])
      return
    }

    // 3. 백그라운드 전환 시 자동 안전 저장 옵저버 등록
    DispatchQueue.main.async {
      self.backgroundObserver = NotificationCenter.default.addObserver(
        forName: UIApplication.didEnterBackgroundNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.stopRecording(discard: false) { _ in }
      }
    }

    // 4. ReplayKit 캡처 시작 (마이크 비활성화)
    recorder.isMicrophoneEnabled = false

    recorder.startCapture(handler: { [weak self] (sampleBuffer, sampleType, error) in
      guard let self = self else { return }
      if let error = error {
        print("[InAppAudioRecorder] Capture handler error: \(error)")
        return
      }

      // ⭐️ 핵심: 오직 audioApp (앱 내부 디지털 오디오 버퍼)만 가로챔
      if sampleType == .audioApp && CMSampleBufferIsValid(sampleBuffer) {
        self.lock.lock()
        guard self.isRecording, let writer = self.assetWriter, let input = self.audioInput else {
          self.lock.unlock()
          return
        }

        if !self.isSessionStarted {
          let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
          if writer.status == .unknown {
            writer.startWriting()
            writer.startSession(atSourceTime: pts)
            self.isSessionStarted = true
          }
        }

        if writer.status == .writing && input.isReadyForMoreMediaData {
          self.bufferCount += 1
          if let blockBuffer = CMSampleBufferGetDataBuffer(sampleBuffer) {
            let length = CMBlockBufferGetDataLength(blockBuffer)
            self.totalAudioBytes += length

            // 피크 진폭 측정 (무음 여부 판별 - Int32 변환으로 -32768 오버플로우 방지)
            var dataPtr: UnsafeMutablePointer<Int8>?
            if CMBlockBufferGetDataPointer(blockBuffer, atOffset: 0, lengthAtOffsetOut: nil, totalLengthOut: nil, dataPointerOut: &dataPtr) == noErr, let ptr = dataPtr {
              let sampleCount = length / 2
              let int16Ptr = ptr.withMemoryRebound(to: Int16.self, capacity: sampleCount) { $0 }
              let samplesToCheck = min(sampleCount, 256)
              for i in 0..<samplesToCheck {
                let sampleVal = Int32(int16Ptr[i])
                let amp = abs(sampleVal)
                if amp > self.peakAmplitude {
                  self.peakAmplitude = amp
                }
              }
            }
          }
          input.append(sampleBuffer)
        }
        self.lock.unlock()
      }
    }) { [weak self] error in
      guard let self = self else { return }

      if let error = error {
        self.cleanup()
        let isCancelled = (error as NSError).code == -5801 || error.localizedDescription.contains("cancelled") || error.localizedDescription.contains("denied")
        completion([
          "success": false,
          "cancelled": isCancelled,
          "error": isCancelled ? "사용자가 화면 캡처 권한을 거부했거나 취소했습니다." : "캡처 시작 실패: \(error.localizedDescription)"
        ])
        return
      }

      completion([
        "success": true,
        "filePath": targetURL.path,
        "outputUri": targetURL.absoluteString
      ])
    }
  }

  func stopRecording(discard: Bool, completion: @escaping ([String: Any]) -> Void) {
    lock.lock()
    guard isRecording else {
      lock.unlock()
      completion(["success": false, "error": "진행 중인 녹음이 없습니다."])
      return
    }
    isRecording = false
    stopTimer?.cancel()
    stopTimer = nil
    let durationMs = recordStartTime != nil ? Int(Date().timeIntervalSince(recordStartTime!) * 1000.0) : 0
    lock.unlock()

    if let observer = backgroundObserver {
      NotificationCenter.default.removeObserver(observer)
      backgroundObserver = nil
    }

    let recorder = RPScreenRecorder.shared()
    recorder.stopCapture { [weak self] (stopError) in
      guard let self = self else { return }

      if discard {
        if let url = self.outputURL {
          try? FileManager.default.removeItem(at: url)
        }
        self.cleanup()
        completion([
          "success": true,
          "discarded": true
        ])
        return
      }

      guard let writer = self.assetWriter, let input = self.audioInput, self.isSessionStarted else {
        let count = self.bufferCount
        let bytes = self.totalAudioBytes
        if let url = self.outputURL {
          try? FileManager.default.removeItem(at: url)
        }
        self.cleanup()
        completion([
          "success": false,
          "empty": true,
          "bufferCount": count,
          "totalBytes": bytes,
          "isSilent": true,
          "error": "녹음된 오디오 버퍼가 없습니다. (영상이 재생 중일 때 녹음해주세요)"
        ])
        return
      }

      input.markAsFinished()
      writer.finishWriting {
        let count = self.bufferCount
        let bytes = self.totalAudioBytes
        let peak = self.peakAmplitude
        let url = self.outputURL
        var fileSize: Int64 = 0

        if let path = url?.path, let attrs = try? FileManager.default.attributesOfItem(atPath: path) {
          fileSize = (attrs[.size] as? NSNumber)?.int64Value ?? 0
        }

        self.cleanup()

        let isSilent = peak == 0 || bytes == 0
        let writerErr = writer.error?.localizedDescription
        let ok = (writer.status == .completed) && fileSize > 0
        completion([
          "success": ok,
          "error": ok ? nil : (writerErr ?? "파일 저장 실패"),
          "bufferCount": count,
          "totalBytes": bytes,
          "peakAmplitude": peak,
          "isSilent": isSilent,
          "fileSize": fileSize,
          "durationMs": durationMs,
          "filePath": url?.path ?? "",
          "outputUri": url?.absoluteString ?? "",
          "audioFormat": "AAC 256kbps 44.1kHz Stereo"
        ])
      }
    }
  }

  func isCurrentlyRecording() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return isRecording
  }

  func runPocTest(durationSeconds: Double, completion: @escaping ([String: Any]) -> Void) {
    let seconds = durationSeconds > 0 ? durationSeconds : 5.0
    startRecording(destinationPath: nil) { [weak self] startRes in
      guard let self = self else { return }
      guard (startRes["success"] as? Bool) == true else {
        completion(startRes)
        return
      }

      let timer = DispatchSource.makeTimerSource(queue: DispatchQueue.global(qos: .userInitiated))
      timer.schedule(deadline: .now() + seconds)
      timer.setEventHandler { [weak self] in
        self?.stopRecording(discard: false) { stopRes in
          var result = stopRes
          result["requestedDuration"] = seconds
          completion(result)
        }
      }
      self.stopTimer = timer
      timer.resume()
    }
  }

  private func resolveDestUrl(_ pathOrUri: String) -> URL? {
    let trimmed = pathOrUri.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty { return nil }
    if trimmed.hasPrefix("file://") {
      let path = String(trimmed.dropFirst(7)).removingPercentEncoding ?? String(trimmed.dropFirst(7))
      return URL(fileURLWithPath: path)
    }
    return URL(fileURLWithPath: (trimmed as NSString).expandingTildeInPath)
  }

  private func cleanup() {
    lock.lock()
    defer { lock.unlock() }
    isRecording = false
    isSessionStarted = false
    assetWriter = nil
    audioInput = nil
    stopTimer?.cancel()
    stopTimer = nil
    recordStartTime = nil
    if let observer = backgroundObserver {
      NotificationCenter.default.removeObserver(observer)
      backgroundObserver = nil
    }
  }
}
#endif
