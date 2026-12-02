# Android VAD 성능 개선 수정 지시서

- 작성일: 2026-11-24
- 대상 모듈: `modules/speater-vad` (Android), `src/services/vadService.ts`, `src/hooks/vadStudy/*`
- 측정 기기: SM-T583 (Exynos 7870, 4×A53 1.6GHz, armeabi-v7a **32bit only**, Android 8.0 / SDK 26, heap 192MB, 여유 메모리 ~56MB + 스왑 615MB)
- 측정 샘플: 55분 mp3 (42MB, 44.1kHz stereo, PCM 442MB, 패킷 100,674개)
- 비교 기준: iOS 네이티브(xpeater_audio) 동일 파일 **2~3초**

---

## 0. 측정 근거 (실기기, 앱과 동일한 MediaCodec 루프를 `app_process`로 실행)

| 실험 | 10분 오디오 | 1시간 환산 |
|---|---|---|
| 디코드만 (연산 0) | 32.5 s | ~195 s |
| 현재 파이프라인 (toMono → 리샘플 → framer) | 37.4 s | ~225 s |
| 정수(int16) 에너지 경로로 교체 | 37.6 s | ~225 s |
| **4분할 병렬 디코드** | **5.9 s** | **~35 s** |
| **4분할 병렬 + 연산** | **6.4 s** | **~38 s** |
| 2분할 병렬 | 10.5 s | ~63 s |
| 6·8분할 병렬 | 33~35 s (직렬로 붕괴) | — |

보조 측정:
- 웨이브폼 캐시(JSON 2.0MB, 65,747×3 float) `JSONObject` 파싱 **514ms + 배열 변환 38ms = 0.55s** (UI 스레드 `onDraw` 안에서 실행)
- 디코드 중 시스템 CPU **71% 유휴** → 병목은 CPU가 아니라 **패킷당 MediaCodec 왕복 지연(약 1.4ms/패킷)**
- 디코드 스레드 1개 기준 연산 비중 **12%** → 리샘플러 최적화는 무의미

**결론: 이득의 99%는 (A) 병렬 분할 + (B) 캐시 파싱 제거에서 나온다.**

---

## 1. 범위

| ID | 작업 | 우선순위 | 기대 효과 |
|---|---|---|---|
| A | 4분할 병렬 분석 | P0 | 1시간 분석 160~225 s → **35~40 s** |
| B | 바이너리 웨이브폼 캐시 + 비동기 로드 | P0 | 재시청 시 0.55 s UI 프리즈 → **10ms 이하** |
| C | mediaKey 안정화 | P0 | URL 서명 변경 시 불필요한 재분석/중복 캐시 제거 |
| D | 릴리즈 빌드 측정 | P0 | 현재 설치본은 Metro 개발 빌드 (성능 수치 무효) |

비범위(이번 작업에서 하지 않음):
- 리샘플러/`toMono` 알고리즘 변경 (측정상 이득 없음)
- 네이티브 디코더(minimp3 등) 도입
- iOS 코드 변경 (동작 동일성 유지 목적)

---

## 2. 절대 하지 말 것 (실측으로 확인된 함정)

1. **`dequeueOutputBuffer(info, -1L)` 블로킹 금지.** 이 기기(Android 8.0/삼성)에서 EOS 이후 영구 대기(데드락)가 재현됨. 현재의 논블로킹 루프(`dequeueOutputBuffer(info, 0)` + 250µs)는 의도된 회피책이므로 유지한다.
2. **async(callback) MediaCodec 금지.** 메모리 압박 상황에서 프로세스가 LMK에 의해 `Killed`.
3. **동시 코덱 6개 이상 금지.** 4개까지 선형 이득, 5개부터 직렬 수준으로 붕괴.
4. **`onDraw` 안에서 디스크 I/O 금지.** (현재 `resolveWaveform()`이 이걸 하고 있음 — 작업 B에서 제거)
5. **프레임 루프 fps 변경 금지.** 이미 32ms 캡(=30fps, iOS `minimumInterval: 1/30`과 동일)이 적용되어 있다. 이전 분석 메모의 "60fps 루프"는 사실이 아님.

---

## 3. 작업 A — 4분할 병렬 분석

### A-1. 목표 / 수용 기준

- 1시간 분량 분석이 **40초 이내** (현재 160~225초)
- 결과 엔벨로프가 단일 패스 결과와 **프레임 경계 ±1프레임** 이내로 일치
- 기존 골든 벡터 테스트(`NativeVADAnalyzerTest`) 전부 통과
- 취소 시 워커 4개 전부 정리(코덱 release) 후 100ms 내 종료
- 코덱 생성 실패 시 4 → 2 → 1 자동 강등 후 정상 완료

### A-2. 설계 개요

```
analyze()
  ├─ extractor 열기 (트랙 탐색 + duration + DRM 확인 전용)
  ├─ 캐시 히트면 즉시 반환 (기존 로직 유지)
  ├─ 프레임 그리드 결정 (fps, targetRate, samplesPerFrame)   ← 기존 규칙 그대로
  ├─ 병렬 조건 미충족(WAV raw / 60초 미만 / 1코어) → 기존 단일 패스
  └─ 병렬 실행
       worker k (0..3):
         자체 MediaExtractor + 자체 MediaCodec
         구간 [k*chunkFrames, (k+1)*chunkFrames) 를 디코드
         GridSink 가 전역 FloatArray 의 절대 인덱스에 직접 기록
       완료 후 frameCount 확정 → makeEnvelope → makeWaveformData → 캐시 저장
```

핵심 원칙:
- **병합 단계 없음.** 각 워커가 전역 배열의 자기 구간에 바로 쓴다.
- **상태 공유 없음.** `MediaFormat`, `MediaExtractor`, `MediaCodec`, `Framer` 모두 워커 전용.
- 실패는 조용히 부분 결과를 만들지 않는다. 한 워커라도 실패하면 전체 재시도(강등) 또는 예외.

### A-3. 변경 1 — `FrameSink` 추상화 (`NativeVADAnalyzer.kt`)

현재 `FastResampler`는 `Framer`를 직접 참조하고 `framer.sumSq/peak/count`를 로컬로 캐시한 뒤
`framer.rmsFrames.add(...)`를 호출한다. 이를 인터페이스로 분리한다.

```kotlin
internal interface FrameSink {
  val samplesPerFrame: Int
  val eps: Float
  var sumSq: Double
  var peak: Float
  var count: Int
  fun emitFrame(rms: Float, peak: Float)   // 이미 eps 클램프된 값이 들어온다고 가정하지 말 것
}
```

- `Framer`를 `Framer(...) : FrameSink` 로 변경. `emit()` 내부의 `max(rms, eps)` 클램프는 유지.
- `FastResampler(inRate, outRate, sink: FrameSink)` 로 시그니처 변경.
  - 본문에서 `rmsList.add(...)`, `peakList.add(...)` 를 `sink.emitFrame(...)` 로 치환.
  - `framer.push(sample)` → `sink.pushWord`가 필요하므로, `flush()`에서 쓰는 누적 호출은
    기존 `Framer.push`와 동일한 의미의 `fun push(sample: Float)` 를 인터페이스에 추가한다.
- **주의:** `sumSq/peak/count` 로컬 캐시 구조(핫루프 성능)는 절대 바꾸지 말 것.
  인터페이스에 프로퍼티로 노출하고 `sink.sumSq = fSumSq` 방식으로 되돌려 쓰는 현재 형태를 유지한다.

신규 `GridSink`:

```kotlin
internal class GridSink(
  private val rmsOut: FloatArray,
  private val peakOut: FloatArray,
  private val startIndex: Int,
  override val samplesPerFrame: Int,
  override val eps: Float
) : FrameSink {
  override var sumSq = 0.0
  override var peak = 0f
  override var count = 0
  var endIndexExclusive = Int.MAX_VALUE   // 프레임 수 확정 후 설정
  private var next = startIndex

  override fun emitFrame(rms: Float, peakValue: Float) {
    if (next >= endIndexExclusive || next >= rmsOut.size) { next++; return }  // 초과분 폐기
    rmsOut[next] = max(rms, eps)
    peakOut[next] = max(peakValue, eps)
    next++
  }
  override fun push(sample: Float) { /* Framer.push와 동일 구현, emitFrame 호출 */ }
  fun flushRemainder() { if (count > 0) emitFromAccumulator() }
}
```

- `Framer.emit()`/`push()` 구현을 그대로 복사해 `GridSink`에 둔다 (동작 동일성).
- 단위 테스트에서 `Framer`와 `GridSink`가 같은 입력에 대해 같은 값을 내는지 검증한다.

### A-4. 변경 2 — `decodeRange` 추출

`decodeAudioFrames`(299~509행)를 다음 두 함수로 분리한다.

1. `decodeAudioFrames(...)` — **기존 단일 패스 유지** (WAV raw, 60초 미만, 강등 경로, 테스트 기준 구현)
2. `decodeRange(source, trackIndex, decoderName, startSec, endSec, sink, isCancelled)` — 워커 1개분

`decodeRange` 요구사항:
- 자체 `MediaExtractor` 생성 → `selectTrack(trackIndex)` → `seekTo((startSec*1e6).toLong(), SEEK_TO_CLOSEST_SYNC)`
- 자체 `MediaCodec.createByCodecName(decoderName)` (없으면 `createDecoderByType(mime)`)
- `getTrackFormat(trackIndex)` 로 **각자 MediaFormat을 다시 읽는다** (부모의 MediaFormat 인스턴스를 공유하지 말 것)
- 디코드 루프는 기존 논블로킹 루프와 동일. 단, 종료 조건이 `endSec`:
  - 입력 단계에서 `extractor.sampleTime >= endSecUs` 이면 EOS 큐잉
- **경계 정렬(권장, ±1프레임 → ±1샘플):**
  - `seekTarget = max(0.0, startSec - 0.5)` 로 미리 seek
  - 첫 출력 버퍼의 `info.presentationTimeUs`를 `firstPtsUs`로 기록
  - `skipMonoSamples = max(0, round((startSec - firstPtsUs/1e6) * outRate))`
  - `toMono` 결과에서 `skipMonoSamples` 만큼 버린 뒤 `resampler.process(...)` 호출
  - 이 정렬을 생략해도 허용 오차(±1프레임) 내이므로, 일정이 빠듯하면 1차 구현에서 생략 가능
- `try/finally` 로 `codec.stop()/release()`, `extractor.release()` 보장
- 루프마다 `isCancelled()` 확인 (기존과 동일)

### A-5. 변경 3 — 오케스트레이터

`analyze()` 안에서 단일 패스 대신 병렬 경로를 선택한다.

```kotlin
val targetFrames = max(1, ceil(totalDuration * framesPerSecond).toInt())
val cores = Runtime.getRuntime().availableProcessors()
val maxByLength = max(1, targetFrames / (framesPerSecond * 30)) // 청크 최소 30초
val workers = min(4, min(cores, maxByLength))

val rmsOut = FloatArray(targetFrames + framesPerSecond * 2)
val peakOut = FloatArray(targetFrames + framesPerSecond * 2)
val chunkFrames = ceil(targetFrames.toDouble() / workers).toInt()

// 워커 k: startSec = (k*chunkFrames)/fps, endSec = ((k+1)*chunkFrames)/fps (마지막은 totalDuration)
```

- 실행: `Executors.newFixedThreadPool(workers)` 를 **호출마다 생성 후 `shutdownNow()`**.
- 각 워커는 `GridSink(rmsOut, peakOut, startIndex = k*chunkFrames, ...)`.
- `GridSink.endIndexExclusive = min(rmsOut.size, (k+1)*chunkFrames + fps)` (경계 여유 1초).
- 전체 완료 후:
  - `frameCount` = 각 워커가 실제로 기록한 마지막 인덱스 + 1 의 최대값
  - `rmsFrames = rmsOut.copyOf(frameCount)`, `peakFrames = peakOut.copyOf(frameCount)`
  - `decoded = makeEnvelope(rmsFrames, peakFrames, fps, eps)` → 이후 기존 경로 그대로
- **fps/targetRate 결정 규칙은 기존 `decodeAudioFrames` 앞부분(306~323행)과 100% 동일하게** 유지한다. 이 값이 틀리면 iOS와 프레임 그리드가 어긋난다.

강등 규칙:
```
workers = 4 시도
  ├─ 어떤 워커든 codec configure/start 에서 IllegalStateException/CodecException → 전체 취소
  │    → workers = 2 로 재시도
  └─ 2도 실패 → 단일 패스(decodeAudioFrames)로 폴백
```
- 강등 시 이미 시작된 워커는 interrupt + `isCancelled` 플래그로 중단하고 코덱을 해제한다.
- 강등 사실은 `Log.w("SpeaterVad", "parallel degraded to N")` 로 남긴다 (릴리즈 포함, 1줄).

### A-6. 진행률 / 부분 결과

현재 `firstEmitThreshold = fps*35`, `secondEmitThreshold = fps*120` 은 청크 구조에서 의미가 없으므로 교체한다.

- 청크 완료마다 **진행률 이벤트** 전송:
  - `onAnalysisProgress` `{ mediaKey, progress }`, progress = `완료청크/workers * 0.98`
- **부분 세그먼트**는 50% 지점에서 1회만:
  - `완료된 청크 누적 프레임 >= targetFrames * 0.5` 이고 `targetFrames >= fps*120` 일 때
  - `buildSegments(makeEnvelope(rms[0..n), peak[0..n), fps, eps), totalDuration = n/fps, ...)`
  - 기존 `onPartialSegments` 이벤트 포맷 유지 (`segments`, `progress`)
- 최종 결과는 기존과 동일하게 `promise.resolve(...)`.

JS 변경 (`src/hooks/vadStudy/useVadPipeline.ts`):
- `addAnalysisProgressListener` 추가 → `setVadProgress(event.progress)`
- `modules/speater-vad/src/index.ts` 에 `addAnalysisProgressListener` export 추가 (네이티브 `onAnalysisProgress`는 이미 Events 선언됨)

### A-7. 수용 기준 (A)

- [ ] 55분 파일 실기기 1회 분석 **40초 이내** (3회 연속 측정, OOM/LMK 없음)
- [ ] `NativeVADAnalyzerTest` 골든 벡터 전부 통과
- [ ] 신규 테스트: 4분할 결과 vs 단일 패스 결과 차이 ≤ 1프레임
- [ ] 분석 중 취소 → 100ms 내 종료, 코덱 누수 없음(연속 10회 취소 후에도 정상 분석)
- [ ] 강등 경로(workers=2, 1) 각각 1회 이상 실측 확인
- [ ] `npx tsc --noEmit`, `npx expo lint` 통과

### A-8. 테스트

JVM 단위 테스트(`modules/speater-vad/android/src/test/...`)로 가능한 것:

```kotlin
@Test fun gridSinkMatchesSinglePassFramer() {
  // 1) 단일 패스: FastResampler + Framer 로 60초 신호 처리
  // 2) 4분할: 구간별 FastResampler(새 인스턴스) + GridSink → 전역 배열
  // 3) 두 결과를 frameCount 기준으로 비교, 각 프레임 차이 <= 1e-4f
}
```

MediaCodec은 JVM 테스트에서 불가 → 실기기 측정으로 대체:
```bash
# 릴리즈 빌드 설치 후
adb logcat -c
adb logcat -s SpeaterVad | grep -E "analyze|chunk|degraded"
```

---

## 4. 작업 B — 바이너리 캐시 + 비동기 로드

### B-1. 목표

- 캐시 로드 시간 **550ms → 20ms 이하**
- `onDraw` 안에서 파일 I/O 및 파싱 **완전 제거**
- 재시청 시 타임라인 진입 시 프레임 드랍 없음

### B-2. 파일 포맷 (`.wf`, little-endian)

| offset | type | field |
|---|---|---|
| 0 | char[4] | magic `"VCWF"` |
| 4 | u16 | version = 1 |
| 6 | u16 | reserved = 0 |
| 8 | f32 | duration |
| 12 | i32 | samplesPerSecond |
| 16 | f32 | averageNoiseFloorDB |
| 20 | f32 | peakDB |
| 24 | i32 | frameCount |
| 28 | f32[frameCount] | amplitudes |
| … | f32[frameCount] | dbLevels |
| … | f32[frameCount] | peakDBLevels |

- 크기 예: 65,747 프레임 → `28 + 3*65,747*4 = 789KB` (기존 JSON 2.0MB의 38%)
- 읽기: `File.readBytes()` → `ByteBuffer.wrap(...).order(LITTLE_ENDIAN)` → `FloatArray(n)` + `asFloatBuffer().get(...)` (원소별 파싱 금지)
- 쓰기: `ByteBuffer.allocate(size)` 에 bulk put → 기존 `writeAtomic` 을 `writeAtomicBytes(File, ByteArray)` 로 확장해 재사용

### B-3. 코드 변경 (`WaveformCacheManager.kt`)

- `ensureInitialized`: 디렉터리를 `VoiceCast/WaveformCache_v5` 로 변경. 초기화 시 `WaveformCache_v4` 디렉터리가 있으면 **1회 삭제**(마이그레이션 없음 — 재분석 비용 < 마이그레이션 코드 유지비).
- `waveformFile(mediaKey)`: 확장자 `.wf`
- `save`: `waveform.toJsonString()` → `WaveformCodec.encode(waveform)` (byte)
- `loadWaveform`: `WaveformData.fromJsonString` → `WaveformCodec.decode(bytes)`
  - magic/version 불일치, `frameCount` 범위 초과, 파일 크기 부족 → `null` 반환(손상 캐시는 조용히 무시하고 재분석)
- 신규 `loadWaveformAsync(mediaKey, onLoaded: (WaveformData?) -> Unit)`:
  - 기존 `ioExecutor` 사용, 완료 콜백은 `Handler(Looper.getMainLooper())` 로 post
  - `mediaKey` 재진입 대비 세대 카운터는 호출자(뷰)에서 관리
- `clearAll`: v5 + v4 디렉터리 모두 정리
- `.segs`(JSON, 40KB)는 **변경하지 않는다** (파싱 비용 미미, iOS와 포맷 공유 필요 없음)

신규 파일 `WaveformCodec.kt`:
```kotlin
internal object WaveformCodec {
  fun encode(w: WaveformData): ByteArray
  fun decode(bytes: ByteArray): WaveformData?   // 검증 실패 시 null
}
```

### B-4. 뷰 변경 (`SpeaterTimelineView.kt`)

현재: `onDraw` → `resolveWaveform()` → `WaveformCacheManager.loadWaveform()` (디스크 파싱)

변경:
1. `resolveWaveform()` 은 **메모리 캐시 조회만** 한다 (`WaveformCacheManager.peekMemory(mediaKey)`).
2. `mediaKey` 가 바뀌는 시점(모델 setter)에 비동기 로드 시작:
   ```kotlin
   fun onMediaKeyChanged(newKey: String) {
     loadGeneration++
     val gen = loadGeneration
     cachedWaveform = WaveformCacheManager.peekMemory(newKey)
     invalidate()
     if (cachedWaveform == null && newKey.isNotEmpty()) {
       WaveformCacheManager.loadWaveformAsync(newKey) { wf ->
         if (gen == loadGeneration) { cachedWaveform = wf; invalidate() }
       }
     }
   }
   ```
3. `onDraw` 에서는 `cachedWaveform` 만 참조. 로드 전에는 기존과 동일하게 파형 없이 그린다.
4. `WaveformCacheManager` 에 `peekMemory(mediaKey): WaveformData?` 추가 (기존 `memoryCache.get`).

### B-5. 수용 기준 / 테스트 (B)

- [ ] 캐시 히트 시 첫 프레임에 파형 표시, 로드 소요 **20ms 이하** (`System.nanoTime` 로그로 확인)
- [ ] `onDraw` 안에 `File`, `readText`, `JSONObject` 참조가 **없음** (grep으로 확인)
- [ ] `WaveformCodec` round-trip 테스트: 합성 `WaveformData` → encode → decode → **모든 float 비트 동일**
- [ ] 손상 파일(0바이트, 잘린 파일, magic 불일치)에서 예외 없이 `null` → 재분석
- [ ] v4 → v5 마이그레이션: 구버전 캐시가 남아 있어도 정상 동작, v4 디렉터리 삭제됨

---

## 5. 작업 C — mediaKey 안정화

현재: `src/services/vadService.ts:107`
```ts
export function getVadMediaKey(episode: { id: string; audioUrl?: string }): string {
  return `${episode.id}|${episode.audioUrl ?? ''}`;
}
```

문제: CDN 서명/쿼리스트링만 바뀌어도 키가 달라져 재분석. (실기기 캐시에 동일 크기 799,791B `.wave` 2개 확인)

변경:
```ts
export function getVadMediaKey(episode: { id: string; audioUrl?: string }): string {
  const raw = episode.audioUrl ?? '';
  const path = raw.split('#')[0].split('?')[0];   // 서명/토큰 제거
  return `v2|${episode.id}|${path}`;
}
```

- 키 포맷이 바뀌므로 기존 캐시는 자동 무효화된다(작업 B에서 디렉터리도 새로 시작하므로 이중 안전).
- **트레이드오프 명시:** 같은 경로에서 실제 오디오 내용이 교체되면 stale 캐시가 남는다. 현재 앱은 에피소드 단위로 URL이 고정되므로 허용. 필요 시 `vadAudioCache` 의 로컬 파일 크기를 키에 포함하는 후속 작업으로 보완.
- `hasCachedWaveform`, `getCachedSegmentsAsync`, `resegmentAsync` 는 모두 이 키를 그대로 쓰므로 추가 변경 없음.

수용 기준:
- [ ] 같은 에피소드를 서명만 바꿔 재호출 → `hasCachedWaveform === true`
- [ ] 다른 에피소드 → `false`

---

## 6. 작업 D — 릴리즈 빌드 측정

현재 설치본은 **Metro 개발 빌드**다 (APK에 `index.android.bundle` 없음, `libhermestooling.so` 포함, `flags=[ DEBUGGABLE ]`).
따라서 지금 체감하는 스크롤/탭 버벅임은 릴리즈 성능이 아니다.

절차:
1. `eas build --profile preview --platform android` 또는 `npx expo run:android --variant release`
2. 동일 55분 에피소드로 측정:
   - 첫 분석 시간 (A 적용 후)
   - 캐시 히트 재진입 시간 (B 적용 후)
   - 스크럽 중 프레임 드랍 (`adb shell dumpsys gfxinfo com.htmsejong.voicecast framestats`)
3. 측정값을 본 문서 하단 "측정 기록"에 추가

**주의:** A/B 코드 변경 자체는 릴리즈 빌드 없이도 검증 가능하지만, 최종 성능 수치는 반드시 릴리즈 빌드로 기록한다.

---

## 7. 롤백 계획

| 작업 | 롤백 방법 | 위험도 |
|---|---|---|
| A (병렬 분석) | `analyze()` 에 `const val PARALLEL_ANALYSIS = false` 플래그 → 단일 패스. 강등 경로가 이미 단일 패스를 포함하므로 코드 제거 없이 즉시 복귀 | 낮음 |
| B (바이너리 캐시) | 디렉터리를 `v4`로 되돌리고 `.wave` JSON 경로 복원. 캐시는 어차피 파생 데이터라 삭제만으로 복구 | 낮음 |
| C (mediaKey) | 문자열 조합 1줄 되돌림. 캐시 재생성 비용만 발생 | 매우 낮음 |

A와 B는 **반드시 별도 커밋**으로 분리한다. (B는 캐시 포맷 변경이라 롤백 단위가 다름)

---

## 8. 최종 체크리스트

- [ ] `EnvelopeStrategyBenchmarkTest.kt` 삭제 (측정 전용 임시 파일)
- [ ] `SpeaterTimelineView.kt` 의 `import android.graphics.Color` 유지 (빌드 차단 해소분)
- [ ] 기기 임시 파일 정리: `adb shell rm -f /data/local/tmp/bench.*`
- [ ] `npx tsc --noEmit`
- [ ] `npx expo lint`
- [ ] `cd android && ./gradlew :speater-vad:testDebugUnitTest`
- [ ] `npx expo-doctor` (의존성 변경 없으므로 참고용)
- [ ] 실기기 3회 연속 분석 성공 (OOM 없음)
- [ ] 측정 기록 작성

---

## 9. 부록 — 측정 명령

```bash
# 단일 패스 기준값 (변경 전 회귀 비교용)
adb shell 'CLASSPATH=/data/local/tmp/bench.dex app_process /system/bin --nice-name=bench \
  Bench /data/local/tmp/bench.mp3 - 600000000'

# 앱 분석 시간 (A 적용 후)
adb logcat -c && adb logcat -s SpeaterVad

# 캐시 로드 시간 (B 적용 후)
adb logcat -s SpeaterVad-Cache
```

## 10. 측정 기록 (2026-11-24, SM-T583 실기기)

측정 방법: 앱을 재설치하지 않고, 모듈의 **실제 컴파일 산출물**(`NativeVADAnalyzer`, `WaveformCodec`, `WaveformCacheManager`)을
kotlin-stdlib와 함께 dex로 묶어 `app_process`로 직접 실행. 샘플은 55분 mp3 (42MB, 44.1kHz stereo, 65,747 프레임 @25fps).

| 항목 | 변경 전 | 변경 후 | 비고 |
|---|---|---|---|
| 55분 분석 (단일 패스) | 160~225 s | — | 기존 캐시 JSON이 이 경로의 산출물 |
| **55분 분석 (병렬 4)** | — | **31.3 ~ 31.7 s** (3회) | 워커 4개가 각 31 s씩 동시 완료 = 완전 병렬 |
| 1시간 환산 | ~175~245 s | **~35 s** | 5.0~7.0배 개선 |
| 진행률 이벤트 | — | 0.245 / 0.49 / 0.735 / 0.98 | 청크 완료마다 정상 발생 |
| 캐시 로드 (JSON → `.wf`) | **587 ms** (재확인) | **2~3 ms** (read+decode) | 789 KB, encode 1 ms |
| v4 → v5 경로 | — | `<cache>/VoiceCast/WaveformCache_v5` | 초기 구현에서 `VoiceCast`가 중복되던 버그 수정 |

### 릴리즈 앱 실측 (2026-11-24, `assembleRelease` 설치 후)

| 항목 | 값 |
|---|---|
| 6:39 에피소드 (신규) | **5.9~6.0 s** (워커 4개 각 5,858~5,985 ms), 67배 실시간 |
| 캐시 저장 | `save ok 191584B` → `<cache>/VoiceCast/WaveformCache_v5/963359cf….wf` |
| 콜드 스타트 | 재분석 로그 없음, 파형·세그먼트 즉시 표시 |
| 앱 vs 하네스 | 앱 67배 실시간 < 하네스 106배 실시간 (재생·UI 동시 동작 영향) |

### UI 프레임 통계 (`dumpsys gfxinfo`, 릴리즈 빌드, 리셋 후 측정)

| 시나리오 | 렌더 프레임 | Janky | 50% | 90% | 95% | 99% |
|---|---|---|---|---|---|---|
| 재생만 (6초) | 239 | 24.7% | 10ms | 23ms | 30ms | 42ms |
| 스크럽 5회 | 364 | 21.4% | 8ms | 26ms | 36ms | **150ms** |

해석:
- 90th percentile이 23~26ms → **30fps 예산(33ms) 안에 대부분 들어옴**. gfxinfo는 60Hz vsync(16.7ms) 기준으로
  jank를 세므로 30fps 캡 뷰에서는 20%대 jank가 정상 범위다.
- 스크럽 시 99th percentile만 150ms로 튄다 → MOVE마다 JS로 scrub 이벤트를 보내고
  React가 플레이어 전체를 다시 그리는 비용. 다음 개선 후보 1순위.

### 다음 개선 후보 (미구현)

1. **스크럽 이벤트 스로틀**: 네이티브에서 MOVE당 전송 → 20~30Hz로 제한하고, `ACTION_UP`에서 최종 위치를
   반드시 1회 전송. 150ms 스파이크 제거 기대.
2. **청크 경계 첫 프레임 보정** (§10 상단 참고): 3프레임 오차 제거.
3. `useVadRepeatStateMachine`의 effect가 80ms 틱마다 재생성됨 → 타이머 로직을 ref 기반으로 유지하는 리팩터링 검토.

> 참고: 최초 진단에서 "캐시가 저장되지 않는다"고 보인 것은 오판이었다.
> 분석 도중 `force-stop`으로 취소된 에피소드였고, 정상 완료된 에피소드는 `.wf`가 정상 저장·재사용된다.

### 결과 동등성 (기존 단일 패스 캐시 JSON 대비)

| 지표 | 값 |
|---|---|
| 프레임 수 | 65,747 = 65,747 (완전 일치) |
| duration / fps | 2629.851375 s / 25 (일치) |
| 진폭 오차 | 평균 0.00028, 0.13%(88프레임)만 > 0.01 |
| dB 오차 | 평균 0.017 dB, > 1 dB 는 67프레임 |
| 최대 오차 3건 | 프레임 16,437 / 32,874 / 49,311 = **정확히 청크 경계 첫 프레임** (0.027 / 0.066 / 0.230) |
| 정수 프레임 시프트 | shift=0 이 최적 (평균오차 0.00028 vs ±1프레임 0.105) → 계통적 밀림 없음 |
| **세그먼트 개수** | **564 = 564** |
| 세그먼트 경계 오차 | 시작 평균 6.5 ms, 끝 평균 8.1 ms |
| 1프레임(40 ms) 초과 | 시작 7건 / 끝 11건 (564개 중) |
| ID 불일치 | 9건 / 564 |
| 최악 사례 | #464 시작 2133.91 s → 2135.03 s (**+1.12 s**), 임계값 근처에서 run 병합이 달라진 케이스 |

**판정:** 프레임/세그먼트 수준에서 사실상 동등. 차이는 ①청크 경계 3프레임, ②임계값 근처 67프레임의 1 dB 내외
변동에서 발생하며, 이는 청크별 `seek + decode`가 연속 디코드와 완전히 같은 샘플을 만들 수 없기 때문(MP3 bit reservoir 등).
세그먼트 564개 중 98.7%가 1프레임 이내.

### 남은 개선 여지 (선택)

1. 청크 경계 첫 프레임을 **직전 청크의 연속 디코드 결과**로 채우기: 각 청크가 `endSec + 1/fps`까지 디코드하고,
   `k>0` 청크는 `startFrame+1`부터 기록 → 경계 3프레임 오차 제거. 복잡도 대비 이득이 작아 보류.
2. 임계값 근처 run 병합 변동은 VAD 히스테리시스 특성상 완전 제거 불가. iOS와 1:1 비교가 필요하면
   후처리로 세그먼트 경계를 ±0.12 s 스냅하는 방안 검토.
