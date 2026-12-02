import ExpoModulesCore
import SwiftUI
import UIKit

@MainActor
public final class SpeaterTimelineModel: ObservableObject {
  @Published public var mediaKey: String = ""
  @Published public var segments: [SentenceSegment] = []
  @Published public var isPlaying: Bool = false
  @Published public var playbackRate: Double = 1.0
  @Published public var duration: Double = 0
  @Published public var isLight: Bool = true
  @Published public var segmentRepeatEnabled: Bool = false
  @Published public var abLoopStart: Double = -1
  @Published public var abLoopEnd: Double = -1
  @Published public var bookmarks: [Double] = []
  @Published public var visibleDuration: Double = 10.0

  // Engine time state kept non-published while playing so 20Hz RN prop ticks never trigger SwiftUI body rebuilds
  public var currentTime: Double = 0
  public var lastEngineTime: Double = 0
  public var lastEngineDate: Date = Date()
  public var seekGracePeriodUntil: Date = .distantPast
  public var seekTargetTime: Double = 0
  public var preSeekTime: Double = 0
  public var hasLandedSeekTarget: Bool = false
  public var lastSeekSnapSeq: Int = 0
  public var segmentsVersion: Int = -1

  // RN 브리지 경유 틱은 지연 지터가 커서, 위치를 계단식으로 보정하지 않고
  // 속도(drift)로 부드럽게 흡수한다. (표시 위치 C0 연속 보장 → 툭툭 끊김 제거)
  public var driftCorrection: Double = 0
  private var lastReceivedEngineTime: Double = -1
  private static let maxInterpolationElapsed: Double = 0.75
  // 앞쪽 오차는 빠르게 따라잡고, 뒤쪽(표시가 앞선) 오차는 감속으로만 흡수해 역행(튕김)을 막는다
  private static let forwardSnapThreshold: Double = 0.45
  private static let backwardSnapThreshold: Double = 0.8
  private var pausedAt: Date = .distantPast
  private static let slewWindow: Double = 0.5

  // 프레임마다 디스크/SHA 조회를 하지 않도록 파형을 모델에 캐시
  private var cachedWaveform: WaveformData?
  private var cachedWaveformKey: String = ""
  private var lastWaveformProbe: Date = .distantPast

  public func waveformForRender(now: Date) -> WaveformData? {
    if cachedWaveformKey == mediaKey {
      if let cachedWaveform { return cachedWaveform }
      if now.timeIntervalSince(lastWaveformProbe) < 0.5 { return nil }
    }
    cachedWaveformKey = mediaKey
    lastWaveformProbe = now
    cachedWaveform = WaveformCacheManager.shared.loadWaveform(for: mediaKey)
    return cachedWaveform
  }

  public func invalidateWaveformCache() {
    cachedWaveform = nil
    cachedWaveformKey = ""
    lastWaveformProbe = .distantPast
  }

  /// 렌더 시점의 보간 재생 위치 (재생 중에는 drift 보정 속도 포함)
  public func displayedTime(at now: Date) -> Double {
    guard isPlaying else { return lastEngineTime }
    let elapsed = min(Self.maxInterpolationElapsed, max(0.0, now.timeIntervalSince(lastEngineDate)))
    return lastEngineTime + elapsed * (playbackRate + driftCorrection)
  }

  /// 엔진 틱을 위치 점프 없이 흡수: 현재 표시 위치에서 재앵커링 후 오차는 속도로 상쇄
  private func absorbPlayingTick(_ newTime: Double, now: Date) {
    let projected = displayedTime(at: now)
    let error = newTime - projected
    if error > Self.forwardSnapThreshold || error < -Self.backwardSnapThreshold {
      // Loop / seek jump / 장시간 스톨
      lastEngineTime = newTime
      driftCorrection = 0
    } else {
      lastEngineTime = projected
      // 감속 하한(-60%)으로 표시 시간은 절대 뒤로 가지 않는다
      driftCorrection = max(-playbackRate * 0.6, min(playbackRate * 0.35, error / Self.slewWindow))
    }
    lastEngineDate = now
  }

  public func applySeekSnap(time: Double, seq: Int) {
    guard seq > self.lastSeekSnapSeq else { return }
    self.lastSeekSnapSeq = seq
    self.snapClock(to: time, holdSeek: true)
  }

  public func syncEngineTime(_ newTime: Double) {
    // Expo Fabric은 어떤 prop이 바뀌어도 전체 props를 재전달한다.
    // 같은 currentTime 값의 재전달을 "늦게 도착한 틱"으로 오인하지 않도록 무시.
    if newTime == lastReceivedEngineTime { return }
    lastReceivedEngineTime = newTime

    let now = Date()
    let prev = self.currentTime
    self.currentTime = newTime

    // 1. Seek / Snap 보호 기간 (0.65초 동안 stale tick 및 overshoot 완벽 방어)
    if now < self.seekGracePeriodUntil {
      if !self.hasLandedSeekTarget {
        let closeToTarget = abs(newTime - self.seekTargetTime) <= 0.15
        let droppedToBackwardTarget =
          self.seekTargetTime < self.preSeekTime - 0.08 &&
          newTime < self.preSeekTime - 0.05 &&
          newTime >= self.seekTargetTime - 0.08 &&
          newTime <= self.seekTargetTime + 0.35

        // 착륙 전에는 seekTargetTime 근처의 틱만 수용하고, stale pre-seek 틱은 무조건 무시
        if closeToTarget || droppedToBackwardTarget {
          self.hasLandedSeekTarget = true
          self.lastEngineTime = newTime
          self.driftCorrection = 0
          self.lastEngineDate = now
        }
        return
      }

      // 이미 착륙한 상태: 뒤늦게 도착하는 이전 위치(preSeekTime 등) stale tick은 절대 수용 금지
      let distFromTarget = newTime - self.seekTargetTime
      if distFromTarget < -0.15 || distFromTarget > 0.60 {
        return
      }
    }

    // 2. 일반 재생 모드
    if !self.hasLandedSeekTarget {
      // 보호 기간 내 착륙 실패 또는 최초 틱: 엔진 위치로 바로 정착
      self.hasLandedSeekTarget = true
      self.lastEngineTime = newTime
      self.driftCorrection = 0
      self.lastEngineDate = now
      if !self.isPlaying, abs(newTime - prev) > 0.001 {
        self.objectWillChange.send()
      }
      return
    }

    if self.isPlaying {
      absorbPlayingTick(newTime, now: now)
    } else {
      // 일시정지/버퍼링 직후 도착하는 약간 뒤처진 틱은 무시 (표시가 뒤로 튕기지 않도록)
      let behind = self.lastEngineTime - newTime
      if behind > 0, behind < 0.35, now.timeIntervalSince(self.pausedAt) < 1.0 {
        return
      }
      self.lastEngineTime = newTime
      self.driftCorrection = 0
      self.lastEngineDate = now
      if abs(newTime - prev) > 0.001 {
        self.objectWillChange.send()
      }
    }
  }

  /// 착륙 전 시크 보호 구간에서는 목표 위치에 고정 (xpeater_audio: isSeeking 중 전진 금지)
  public var isSeekPending: Bool {
    !hasLandedSeekTarget
  }

  public func updatePlaying(_ playing: Bool) {
    guard self.isPlaying != playing else { return }
    let now = Date()
    if !playing {
      let nextTime = isSeekPending ? lastEngineTime : displayedTime(at: now)
      self.lastEngineTime = self.duration > 0 ? min(self.duration, max(0.0, nextTime)) : max(0.0, nextTime)
      self.pausedAt = now
    }
    self.driftCorrection = 0
    self.lastEngineDate = now
    self.isPlaying = playing
  }

  public func updatePlaybackRate(_ rate: Double) {
    let safeRate = max(0.25, rate)
    guard abs(self.playbackRate - safeRate) > 0.001 else { return }
    let now = Date()
    if self.isPlaying && !isSeekPending {
      self.lastEngineTime = displayedTime(at: now)
      self.lastEngineDate = now
    }
    self.driftCorrection = 0
    self.playbackRate = safeRate
  }

  public func applySegmentsVersion(_ version: Int) {
    guard version != segmentsVersion else { return }
    guard let parsed = SpeaterTimelineSegmentStore.shared.segments(for: version) else { return }
    segmentsVersion = version
    if segments != parsed {
      segments = parsed
      invalidateWaveformCache()
    }
  }

  public func snapClock(to targetTime: Double, holdSeek: Bool) {
    let now = Date()
    self.preSeekTime = self.lastEngineTime
    self.currentTime = targetTime
    self.lastEngineTime = targetTime
    self.lastEngineDate = now
    self.driftCorrection = 0
    self.lastReceivedEngineTime = -1
    self.seekTargetTime = targetTime
    self.hasLandedSeekTarget = false
    self.seekGracePeriodUntil = holdSeek ? now.addingTimeInterval(0.65) : .distantPast
    self.objectWillChange.send()
  }
}

/// JS → 네이티브 세그먼트 전달 저장소.
/// Expo Fabric은 currentTime(10Hz) 갱신 때마다 전체 props를 재변환/재전달하므로
/// 수백~수천 개 segments를 prop으로 보내면 메인 스레드가 매 틱 막혀 파형이 툭툭 끊긴다.
/// 세그먼트는 버전 단위로 한 번만 넘기고 prop에는 정수 버전만 싣는다.
public final class SpeaterTimelineSegmentStore: @unchecked Sendable {
  public static let shared = SpeaterTimelineSegmentStore()
  private let lock = NSLock()
  private var store: [Int: [SentenceSegment]] = [:]
  private var order: [Int] = []

  public func set(version: Int, segments: [SentenceSegment]) {
    lock.lock()
    defer { lock.unlock() }
    if store[version] == nil { order.append(version) }
    store[version] = segments
    while order.count > 4 {
      store.removeValue(forKey: order.removeFirst())
    }
  }

  public func segments(for version: Int) -> [SentenceSegment]? {
    lock.lock()
    defer { lock.unlock() }
    return store[version]
  }
}

public struct SpeaterTimelineRootView: View {
  @ObservedObject public var model: SpeaterTimelineModel

  public var onSelectTime: (Double, Int) -> Void
  public var onScrubTime: (Double, String) -> Void
  public var onLongPressWaveform: () -> Void

  @State private var isScrubbing = false
  @State private var scrubStartTime: Double = 0
  @State private var scrubPreviewTime: Double = 0
  @State private var lastTickSecond: Int = -1
  @State private var snappedBoundary: Double? = nil

  // xpeater_audio 1:1 geometry proportions: 48pt total = 22pt boxes (top) + 22pt waveform bars (bottom)
  private var windowDuration: Double { max(2.0, model.visibleDuration) }
  private let trackHeight: CGFloat = 48.0
  private let boxHeight: CGFloat = 22.0
  private let maxBarHeight: CGFloat = 22.0
  private let snapToleranceSec: Double = 0.28

  public init(
    model: SpeaterTimelineModel,
    onSelectTime: @escaping (Double, Int) -> Void,
    onScrubTime: @escaping (Double, String) -> Void,
    onLongPressWaveform: @escaping () -> Void
  ) {
    self.model = model
    self.onSelectTime = onSelectTime
    self.onScrubTime = onScrubTime
    self.onLongPressWaveform = onLongPressWaveform
  }

  private func interpolatedTime(at now: Date, maxTimelineDuration: Double) -> Double {
    if isScrubbing {
      return scrubPreviewTime
    }
    if model.isPlaying && !model.isSeekPending {
      return min(maxTimelineDuration, max(0.0, model.displayedTime(at: now)))
    }
    return model.lastEngineTime
  }

  private func binarySearchSegmentIndex(in segments: [SentenceSegment], for time: Double) -> Int? {
    guard !segments.isEmpty else { return nil }
    var low = 0
    var high = segments.count - 1
    var candidate: Int? = nil
    while low <= high {
      let mid = (low + high) / 2
      let seg = segments[mid]
      if time >= seg.start && time < seg.end {
        return mid
      }
      if time < seg.start {
        if time >= seg.start - 0.02 {
          candidate = mid
        }
        high = mid - 1
      } else {
        if time < seg.end + 0.02 && candidate == nil {
          candidate = mid
        }
        low = mid + 1
      }
    }
    return candidate
  }

  public var body: some View {
    TimelineView(.animation(minimumInterval: 1.0 / 60.0, paused: !model.isPlaying && !isScrubbing)) { timeline in
      GeometryReader { geo in
        let width = max(1.0, geo.size.width)
        let pointsPerSecond = max(2.0, width / CGFloat(windowDuration))
        let centerX = width * 0.5
        let halfWindowSec = Double(centerX / pointsPerSecond)
        let maxTimelineDuration = max(model.duration, model.segments.last?.end ?? 0.0, 1.0)
        let interpolated = interpolatedTime(at: timeline.date, maxTimelineDuration: maxTimelineDuration)
        let minVisibleSec = interpolated - halfWindowSec
        let maxVisibleSec = interpolated + halfWindowSec
        let segmentsToRender = !model.segments.isEmpty
          ? model.segments
          : (WaveformCacheManager.shared.loadLatestMemorySegments(for: model.mediaKey) ?? [])
        let waveform = model.waveformForRender(now: timeline.date)
        let activeIdx = binarySearchSegmentIndex(in: segmentsToRender, for: interpolated) ?? -1
        let isLight = model.isLight

        ZStack(alignment: .topLeading) {
          RoundedRectangle(cornerRadius: 6)
            .fill(isLight ? SpeaterThemeTokens.lightTrackBg : SpeaterThemeTokens.darkTrackBg)
            .overlay(
              RoundedRectangle(cornerRadius: 6)
                .stroke(isLight ? Color.black.opacity(0.12) : Color.white.opacity(0.12), lineWidth: 0.8)
            )

          WaveformTimelineCanvasView(
            mediaKey: model.mediaKey,
            waveformData: waveform,
            sentences: segmentsToRender,
            currentSentenceIndex: activeIdx,
            isScrubbing: isScrubbing,
            anchorTime: interpolated,
            minVisibleSec: minVisibleSec,
            maxVisibleSec: maxVisibleSec,
            centerX: centerX,
            pointsPerSecond: pointsPerSecond,
            trackHeight: trackHeight,
            boxHeight: boxHeight,
            maxBarHeight: maxBarHeight,
            abLoopStart: model.abLoopStart,
            abLoopEnd: model.abLoopEnd,
            bookmarks: model.bookmarks,
            isWaveformLoopActive: model.segmentRepeatEnabled,
            isLightAppearance: isLight
          )

          // Central Fixed Playhead (xpeater_audio 1:1)
          RoundedRectangle(cornerRadius: 1)
            .fill(isLight ? SpeaterThemeTokens.lightAccent : (isScrubbing ? SpeaterThemeTokens.darkAccent : Color.white))
            .frame(width: 2, height: trackHeight)
            .shadow(
              color: isLight
                ? SpeaterThemeTokens.lightAccent.opacity(0.35)
                : (isScrubbing ? Color.blue.opacity(0.60) : Color.white.opacity(0.80)),
              radius: 2
            )
            .offset(x: centerX - 1)
        }
        .frame(height: trackHeight)
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .contentShape(Rectangle())
        .onLongPressGesture(minimumDuration: 0.35) {
          guard !isScrubbing else { return }
          UIImpactFeedbackGenerator(style: .medium).impactOccurred()
          onLongPressWaveform()
        }
        .simultaneousGesture(
          SpatialTapGesture()
            .onEnded { value in
              guard !isScrubbing, pointsPerSecond > 0 else { return }
              let tappedTime = interpolated + Double((value.location.x - centerX) / pointsPerSecond)
              if let matchIndex = binarySearchSegmentIndex(in: segmentsToRender, for: tappedTime) {
                let seg = segmentsToRender[matchIndex]
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                model.snapClock(to: seg.start, holdSeek: true)
                onSelectTime(seg.start, matchIndex)
              } else {
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                let clamped = max(0.0, min(maxTimelineDuration, tappedTime))
                model.snapClock(to: clamped, holdSeek: true)
                onSelectTime(clamped, -1)
              }
            }
        )
        .gesture(
          DragGesture(minimumDistance: 5)
            .onChanged { value in
              if !isScrubbing {
                isScrubbing = true
                scrubStartTime = interpolated
                lastTickSecond = Int(interpolated)
                UISelectionFeedbackGenerator().selectionChanged()
              }
              let deltaSec = -Double(value.translation.width / pointsPerSecond)
              var candidate = min(max(0.0, scrubStartTime + deltaSec), maxTimelineDuration)

              var snapped: Double? = nil
              for seg in segmentsToRender {
                if abs(seg.start - candidate) <= snapToleranceSec * 0.45 {
                  snapped = seg.start
                  candidate = seg.start
                  break
                }
              }
              if let snapped {
                if snappedBoundary != snapped {
                  snappedBoundary = snapped
                  UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                }
              } else {
                snappedBoundary = nil
                let secBucket = Int(candidate)
                if secBucket != lastTickSecond {
                  lastTickSecond = secBucket
                  UISelectionFeedbackGenerator().selectionChanged()
                }
              }
              scrubPreviewTime = candidate
              onScrubTime(candidate, "changed")
            }
            .onEnded { _ in
              let finalTime = scrubPreviewTime
              isScrubbing = false
              snappedBoundary = nil
              model.snapClock(to: finalTime, holdSeek: true)
              onScrubTime(finalTime, "ended")
            }
        )
      }
      .frame(height: trackHeight)
    }
  }
}

private struct WaveformTimelineCanvasView: View {
  let mediaKey: String
  let waveformData: WaveformData?
  let sentences: [SentenceSegment]
  let currentSentenceIndex: Int
  let isScrubbing: Bool
  let anchorTime: Double
  let minVisibleSec: Double
  let maxVisibleSec: Double
  let centerX: CGFloat
  let pointsPerSecond: CGFloat
  let trackHeight: CGFloat
  let boxHeight: CGFloat
  let maxBarHeight: CGFloat
  let abLoopStart: Double
  let abLoopEnd: Double
  let bookmarks: [Double]
  var isWaveformLoopActive: Bool = false
  var isLightAppearance: Bool = false
  @Environment(\.displayScale) private var displayScale

  private let abRed = Color(red: 1.0, green: 0.23, blue: 0.19)

  private var repeatSegBgColor: Color {
    isLightAppearance ? Color.white : Color(red: 34 / 255, green: 34 / 255, blue: 38 / 255)
  }
  private var baselineColor: Color {
    isLightAppearance ? Color.black.opacity(0.12) : Color.white.opacity(0.20)
  }
  private var dividerColor: Color {
    isLightAppearance ? Color.black.opacity(0.08) : Color.white.opacity(0.25)
  }
  private var rulerBorderColor: Color {
    isLightAppearance ? Color.black.opacity(0.10) : Color.white.opacity(0.12)
  }
  private var tickColor: Color {
    isLightAppearance ? Color.black.opacity(0.25) : Color.white.opacity(0.25)
  }

  var body: some View {
    Canvas { context, size in
      // 0. AB 루프 반투명 틴트
      drawABRangeTint(in: context, size: size)

      // 0.5. 상단 시간 박스 ("%.1fs")
      drawSegmentBoxes(in: context, size: size)

      let baselineY = size.height - 2.0
      let maxBarH = max(2.0, maxBarHeight)
      let activeIdx: Int? = (currentSentenceIndex >= 0 && currentSentenceIndex < sentences.count)
        ? currentSentenceIndex
        : nil

      var inactiveBlockPath = Path()
      var activeBlockPath = Path()
      var dividerPath = Path()

      var startSegIdx = 0
      if !sentences.isEmpty {
        var low = 0
        var high = sentences.count - 1
        while low <= high {
          let mid = (low + high) / 2
          if sentences[mid].end < minVisibleSec {
            low = mid + 1
          } else {
            startSegIdx = mid
            high = mid - 1
          }
        }
      }

      for idx in startSegIdx..<sentences.count {
        let seg = sentences[idx]
        if seg.start > maxVisibleSec + 4.0 { break }

        let startX = centerX + CGFloat(seg.start - anchorTime) * pointsPerSecond
        let endX = centerX + CGFloat(seg.end - anchorTime) * pointsPerSecond
        guard endX >= -4.0 && startX <= size.width + 4.0 else { continue }

        let segW = max(2.0, endX - startX)
        let blockTop = max(0.0, baselineY - maxBarHeight)
        let segRect = CGRect(x: startX, y: blockTop, width: segW, height: maxBarHeight)
        if idx == activeIdx {
          activeBlockPath.addRect(segRect)
        } else {
          inactiveBlockPath.addRect(segRect)
        }

        dividerPath.addRect(CGRect(x: endX - 0.75, y: blockTop, width: 0.75, height: maxBarHeight))
      }

      if !inactiveBlockPath.isEmpty {
        context.fill(inactiveBlockPath, with: .color(repeatSegBgColor))
        if isLightAppearance {
          context.stroke(inactiveBlockPath, with: .color(Color.black.opacity(0.08)), lineWidth: 0.6)
        }
      }

      if !activeBlockPath.isEmpty {
        let baseActiveBgColor: Color = isLightAppearance
          ? Color(red: 0.08, green: 0.45, blue: 0.95).opacity(0.12)
          : (isWaveformLoopActive
              ? Color(red: 40 / 255, green: 40 / 255, blue: 44 / 255)
              : Color.white.opacity(0.08))
        context.fill(activeBlockPath, with: .color(baseActiveBgColor))
        if isLightAppearance {
          context.stroke(activeBlockPath, with: .color(Color(red: 0.08, green: 0.45, blue: 0.95).opacity(0.50)), lineWidth: 0.8)
        }

        if let activeIdx, activeIdx < sentences.count {
          let activeSeg = sentences[activeIdx]
          let startX = centerX + CGFloat(activeSeg.start - anchorTime) * pointsPerSecond
          let endX = centerX + CGFloat(activeSeg.end - anchorTime) * pointsPerSecond
          let blockEndX = min(endX, centerX)
          let blockClipW = centerX >= startX ? max(0.0, blockEndX - startX) : 0.0
          if blockClipW > 0 {
            var playedBlockCtx = context
            playedBlockCtx.clip(to: Path(CGRect(x: startX, y: 0, width: blockClipW, height: size.height)))
            let progressBlockColor: Color = isLightAppearance
              ? Color(red: 0.08, green: 0.45, blue: 0.95).opacity(0.10)
              : (isWaveformLoopActive
                  ? SpeaterThemeTokens.darkAccent.opacity(0.24)
                  : Color.white.opacity(0.14))
            playedBlockCtx.fill(activeBlockPath, with: .color(progressBlockColor))
          }
        }
      }

      if !dividerPath.isEmpty {
        context.fill(dividerPath, with: .color(dividerColor))
      }

      // 3. 바닥 0dB 수평 기준선
      context.fill(
        Path(CGRect(x: 0, y: baselineY - 0.4, width: size.width, height: 0.8)),
        with: .color(baselineColor)
      )

      // 4. 3-종 타일 캐시 GPU 블릿 (xpeater_audio 1:1)
      let visibleSpanSec = max(2.0, maxVisibleSec - minVisibleSec)
      if let waveformData, waveformData.duration > 0, !waveformData.amplitudes.isEmpty {
        drawCachedWaveformTiles(
          in: context,
          waveform: waveformData,
          baselineY: baselineY,
          maxBarH: maxBarH,
          activeSeg: (activeIdx != nil && activeIdx! < sentences.count) ? sentences[activeIdx!] : nil
        )
      }

      // 5. 상하단 눈금자 (xpeater_audio 1:1)
      drawRulersAndTicks(in: context, size: size, visibleSpanSec: visibleSpanSec)

      // 6. A-B 마커 및 트랙마크 핀 (빨간줄 + 상단 작은 빨간 역삼각형)
      drawABMarkers(in: context, size: size)
      let markRed = Color(red: 1.0, green: 0.231, blue: 0.188) // #FF3B30
      for mark in bookmarks {
        if mark >= minVisibleSec && mark <= maxVisibleSec {
          let mx = centerX + CGFloat(mark - anchorTime) * pointsPerSecond

          // 1. 파형 관통 빨간 줄 (두께 1.5pt)
          let lineRect = CGRect(x: mx - 0.75, y: 5.5, width: 1.5, height: max(0, size.height - 5.5))
          context.fill(Path(lineRect), with: .color(markRed))

          // 2. 상단 아주 작은 빨간 역삼각형 (▼)
          var triangle = Path()
          triangle.move(to: CGPoint(x: mx - 3.5, y: 0))
          triangle.addLine(to: CGPoint(x: mx + 3.5, y: 0))
          triangle.addLine(to: CGPoint(x: mx, y: 5.5))
          triangle.closeSubpath()
          context.fill(triangle, with: .color(markRed))
        }
      }
    }
    .frame(height: trackHeight)
    .allowsHitTesting(false)
  }

  private func drawABRangeTint(in context: GraphicsContext, size: CGSize) {
    guard abLoopEnd > abLoopStart, abLoopStart >= 0 else { return }
    let aX = centerX + CGFloat(abLoopStart - anchorTime) * pointsPerSecond
    let bX = centerX + CGFloat(abLoopEnd - anchorTime) * pointsPerSecond
    let rangeWidth = max(2, bX - aX)
    context.fill(Path(CGRect(x: aX, y: 0, width: rangeWidth, height: size.height)), with: .color(abRed.opacity(0.12)))
    if anchorTime >= abLoopStart && anchorTime <= abLoopEnd {
      let progressWidth = max(0, min(rangeWidth, CGFloat(anchorTime - abLoopStart) * pointsPerSecond))
      context.fill(Path(CGRect(x: aX, y: 0, width: progressWidth, height: size.height)), with: .color(abRed.opacity(0.16)))
    }
  }

  private func drawSegmentBoxes(in context: GraphicsContext, size: CGSize) {
    guard !sentences.isEmpty else { return }

    var low = 0
    var high = sentences.count - 1
    var startIdx = 0
    while low <= high {
      let mid = (low + high) / 2
      if sentences[mid].end < minVisibleSec {
        low = mid + 1
      } else {
        startIdx = mid
        high = mid - 1
      }
    }

    let activeBgColor = isLightAppearance
      ? Color(red: 0.85, green: 0.91, blue: 0.99)
      : SpeaterThemeTokens.playerCardElevated
    let inactiveBgColor = isLightAppearance ? Color.white : SpeaterThemeTokens.playerCard
    let activeProgressColor = isLightAppearance
      ? SpeaterThemeTokens.lightAccent.opacity(0.28)
      : SpeaterThemeTokens.darkAccent.opacity(0.38)
    let borderColor = isLightAppearance
      ? SpeaterThemeTokens.separator.opacity(0.45)
      : SpeaterThemeTokens.playerHairline

    let blockMargin: CGFloat = 1.5
    for i in startIdx..<sentences.count {
      let seg = sentences[i]
      if seg.start > maxVisibleSec { break }

      let rawWidth = CGFloat(seg.duration) * pointsPerSecond
      let boxWidth = max(4.0, rawWidth - blockMargin)
      let startX = centerX + CGFloat(seg.start - anchorTime) * pointsPerSecond + (blockMargin * 0.5)
      guard startX + boxWidth >= -4.0 && startX <= size.width + 4.0 else { continue }

      let isLoopTargetActive = (i == currentSentenceIndex)
      let fillRatio: CGFloat = {
        guard isLoopTargetActive, seg.duration > 0 else { return 0 }
        return CGFloat(min(1.0, max(0.0, (anchorTime - seg.start) / seg.duration)))
      }()

      let boxRect = CGRect(x: startX, y: 2.0, width: boxWidth, height: boxHeight)
      let boxPath = Path(roundedRect: boxRect, cornerRadius: 4)
      context.fill(boxPath, with: .color(isLoopTargetActive ? activeBgColor : inactiveBgColor))

      if isLoopTargetActive && fillRatio > 0 {
        var progCtx = context
        progCtx.clip(to: boxPath)
        progCtx.fill(
          Path(CGRect(x: startX, y: 2.0, width: boxWidth * fillRatio, height: boxHeight)),
          with: .color(activeProgressColor)
        )
      }

      context.stroke(boxPath, with: .color(borderColor), lineWidth: 0.8)

      if boxWidth >= 14 {
        let displayText = String(format: "%.1fs", seg.duration)
        let textColor = isLoopTargetActive
          ? (isLightAppearance ? SpeaterThemeTokens.textPrimary : SpeaterThemeTokens.playerText)
          : (isLightAppearance ? SpeaterThemeTokens.textSecondary : SpeaterThemeTokens.playerTextSecondary)
        let textView = Text(displayText)
          .font(.system(
            size: 10,
            weight: isLoopTargetActive ? .semibold : .medium,
            design: .rounded
          ))
          .foregroundColor(textColor)
        let resolved = context.resolve(textView)
        let innerRect = boxRect.insetBy(dx: 4, dy: 0)
        if innerRect.width > 2 {
          var textCtx = context
          textCtx.clip(to: Path(innerRect))
          let textSize = resolved.measure(in: CGSize(width: CGFloat.greatestFiniteMagnitude, height: boxHeight))
          let drawX = innerRect.minX + max(0, (innerRect.width - textSize.width) * 0.5)
          let drawY = boxRect.minY + (boxHeight - textSize.height) * 0.5
          textCtx.draw(resolved, at: CGPoint(x: drawX, y: drawY), anchor: .topLeading)
        }
      }
    }
  }

  private func drawRulersAndTicks(
    in context: GraphicsContext,
    size: CGSize,
    visibleSpanSec: Double
  ) {
    context.fill(Path(CGRect(x: 0, y: 0, width: size.width, height: 0.6)), with: .color(rulerBorderColor))
    context.fill(Path(CGRect(x: 0, y: size.height - 0.6, width: size.width, height: 0.6)), with: .color(rulerBorderColor))

    let tickSpacing: Double = visibleSpanSec <= 12.0 ? 1.0 : (visibleSpanSec <= 28.0 ? 2.0 : 5.0)
    let majorSpacing: Double = visibleSpanSec <= 12.0 ? 5.0 : 10.0
    let firstTick = ceil(max(0.0, minVisibleSec) / tickSpacing) * tickSpacing
    var t = firstTick
    var tickPath = Path()

    while t <= maxVisibleSec {
      let tickX = centerX + CGFloat(t - anchorTime) * pointsPerSecond
      if tickX >= 0 && tickX <= size.width {
        let isMajor = abs(t.truncatingRemainder(dividingBy: majorSpacing)) < 0.01
        let tickH: CGFloat = isMajor ? 5.0 : 3.0
        tickPath.addRect(CGRect(x: tickX - 0.35, y: 0, width: 0.7, height: tickH))
        tickPath.addRect(CGRect(x: tickX - 0.35, y: size.height - tickH, width: 0.7, height: tickH))
      }
      t += tickSpacing
    }

    if !tickPath.isEmpty {
      context.fill(tickPath, with: .color(tickColor))
    }
  }

  private func drawCachedWaveformTiles(
    in context: GraphicsContext,
    waveform: WaveformData,
    baselineY: CGFloat,
    maxBarH: CGFloat,
    activeSeg: SentenceSegment?
  ) {
    let tileDuration = WaveformTileCache.tileDuration
    let startTile = max(0, Int(floor(minVisibleSec / tileDuration)))
    let endTile = Int(ceil(maxVisibleSec / tileDuration))
    let tileWidth = CGFloat(tileDuration) * pointsPerSecond
    let tileTopY = baselineY - maxBarH

    for tileIdx in startTile...endTile {
      let tileStartSec = Double(tileIdx) * tileDuration
      guard tileStartSec < waveform.duration else { break }
      let tileX = centerX + CGFloat(tileStartSec - anchorTime) * pointsPerSecond
      let tileRect = CGRect(x: tileX, y: tileTopY, width: tileWidth, height: maxBarH)

      if let img = WaveformTileCache.shared.tileImage(
        mediaKey: mediaKey,
        waveform: waveform,
        tileIndex: tileIdx,
        pointsPerSecond: pointsPerSecond,
        waveformAreaH: maxBarH,
        tileType: .default,
        scale: displayScale,
        isLightMode: isLightAppearance
      ) {
        if let activeSeg, activeSeg.end > tileStartSec, activeSeg.start < (tileStartSec + tileDuration) {
          let segStartX = centerX + CGFloat(activeSeg.start - anchorTime) * pointsPerSecond
          let segEndX = centerX + CGFloat(activeSeg.end - anchorTime) * pointsPerSecond
          let leftW = max(0, min(tileX + tileWidth, segStartX) - tileX)
          if leftW > 0.5 {
            var c = context
            c.clip(to: Path(CGRect(x: tileX, y: tileTopY, width: leftW, height: maxBarH)))
            c.draw(Image(decorative: img, scale: displayScale, orientation: .up), in: tileRect)
          }
          let rightStart = max(tileX, segEndX)
          let rightW = max(0, (tileX + tileWidth) - rightStart)
          if rightW > 0.5 {
            var c = context
            c.clip(to: Path(CGRect(x: rightStart, y: tileTopY, width: rightW, height: maxBarH)))
            c.draw(Image(decorative: img, scale: displayScale, orientation: .up), in: tileRect)
          }
        } else {
          context.draw(Image(decorative: img, scale: displayScale, orientation: .up), in: tileRect)
        }
      }

      guard let activeSeg, activeSeg.end > tileStartSec, activeSeg.start < (tileStartSec + tileDuration) else { continue }
      let segStartX = centerX + CGFloat(activeSeg.start - anchorTime) * pointsPerSecond
      let segEndX = centerX + CGFloat(activeSeg.end - anchorTime) * pointsPerSecond

      let playedRightX = min(centerX, segEndX)
      if playedRightX > segStartX {
        let playedW = max(0, min(tileX + tileWidth, playedRightX) - max(tileX, segStartX))
        if playedW > 0, let img = WaveformTileCache.shared.tileImage(
          mediaKey: mediaKey,
          waveform: waveform,
          tileIndex: tileIdx,
          pointsPerSecond: pointsPerSecond,
          waveformAreaH: maxBarH,
          tileType: .activePlayed,
          scale: displayScale,
          isLightMode: isLightAppearance
        ) {
          var c = context
          c.clip(to: Path(CGRect(x: max(tileX, segStartX), y: tileTopY, width: playedW, height: maxBarH)))
          c.draw(Image(decorative: img, scale: displayScale, orientation: .up), in: tileRect)
        }
      }

      let unplayedLeftX = max(centerX, segStartX)
      if segEndX > unplayedLeftX {
        let unplayedW = max(0, min(tileX + tileWidth, segEndX) - max(tileX, unplayedLeftX))
        if unplayedW > 0, let img = WaveformTileCache.shared.tileImage(
          mediaKey: mediaKey,
          waveform: waveform,
          tileIndex: tileIdx,
          pointsPerSecond: pointsPerSecond,
          waveformAreaH: maxBarH,
          tileType: .activeUnplayed,
          scale: displayScale,
          isLightMode: isLightAppearance
        ) {
          var c = context
          c.clip(to: Path(CGRect(x: max(tileX, unplayedLeftX), y: tileTopY, width: unplayedW, height: maxBarH)))
          c.draw(Image(decorative: img, scale: displayScale, orientation: .up), in: tileRect)
        }
      }
    }
  }

  private func drawABMarkers(in context: GraphicsContext, size: CGSize) {
    guard abLoopEnd > abLoopStart, abLoopStart >= 0 else { return }
    let pins = [abLoopStart, abLoopEnd]
    for pinTime in pins {
      guard pinTime >= minVisibleSec - 2.0 && pinTime <= maxVisibleSec + 2.0 else { continue }
      let pinX = centerX + CGFloat(pinTime - anchorTime) * pointsPerSecond
      var tri = Path()
      tri.move(to: CGPoint(x: pinX - 4.5, y: 0))
      tri.addLine(to: CGPoint(x: pinX + 4.5, y: 0))
      tri.addLine(to: CGPoint(x: pinX, y: 7))
      tri.closeSubpath()
      context.fill(tri, with: .color(abRed))
      context.fill(Path(CGRect(x: pinX - 0.5, y: 7, width: 1.0, height: max(0, size.height - 7))), with: .color(abRed.opacity(0.85)))
    }
  }
}

public final class SpeaterTimelineExpoView: ExpoView {
  public let model = SpeaterTimelineModel()

  let onSelectTime = EventDispatcher()
  let onScrubTime = EventDispatcher()
  let onLongPressWaveform = EventDispatcher()

  private var hostingController: UIHostingController<SpeaterTimelineRootView>!

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .clear

    let rootView = SpeaterTimelineRootView(
      model: model,
      onSelectTime: { [weak self] time, segmentIndex in
        self?.onSelectTime([
          "time": time,
          "segmentIndex": segmentIndex,
        ])
      },
      onScrubTime: { [weak self] time, phase in
        self?.onScrubTime([
          "time": time,
          "phase": phase,
        ])
      },
      onLongPressWaveform: { [weak self] in
        self?.onLongPressWaveform([:])
      }
    )

    let controller = UIHostingController(rootView: rootView)
    controller.view.backgroundColor = .clear
    controller.view.translatesAutoresizingMaskIntoConstraints = true
    addSubview(controller.view)
    self.hostingController = controller
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    hostingController.view.frame = bounds
  }
}
