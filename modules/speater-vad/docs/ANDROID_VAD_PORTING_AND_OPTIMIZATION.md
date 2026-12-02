# Android VAD & Waveform Analysis Porting & Optimization Guide

이 문서는 iOS(Swift)의 `NativeVADAnalyzer` 및 VAD 파이프라인을 Android(Kotlin)로 이식하면서 발생한 성능 병목, 아키텍처 차이, 최적화 시행착오 및 검증 결과를 기록하는 공식 기술 문서입니다.

---

## 1. 이식 배경 및 아키텍처 비교

### 1.1 목표
- iOS `NativeVADAnalyzer.swift`의 오디오 파형(Waveform) 추출 및 VAD 문장 분할(Sentence Segmentation) 로직을 Android에서 **1:1 오차 0**으로 완벽하게 재현.
- 기존 iOS의 고속 연산(Apple Accelerate vDSP 기반) 대비 체감 지연이 심한 Android(MediaExtractor + MediaCodec 기반)의 처리 속도 개선.

### 1.2 플랫폼별 아키텍처 비교

```mermaid
flowchart TD
    subgraph iOS ["iOS (Swift)"]
        A1["오디오 파일"] --> B1["AVAssetReader"]
        B1 -- "디코딩 + 리샘플링 (8k/12k)<br>+ 모노 변환 (C 엔진 자동)" --> C1["Float32 PCM 버퍼"]
        C1 --> D1["Apple Accelerate (vDSP)<br>SIMD/NEON 벡터 연산"]
        D1 --> E1["RMS & Peak Envelopes"]
        E1 --> F1["VAD & Valley Split<br>(SentenceSegment)"]
    end

    subgraph Android ["Android (Kotlin - Optimized)"]
        A2["오디오 파일"] --> B2["MediaExtractor + MediaCodec<br>(250µs Non-blocking Polling)"]
        B2 -- "디코딩 버퍼 (44.1k/48k Stereo 16bit)" --> C2["DirectByteBuffer (Zero-slice)"]
        C2 --> D2["toMono() (JNI Bulk Copy)"]
        D2 --> E2["FastResampler & Framer<br>(레지스터 레벨 인라인 배치 연산)"]
        E2 --> F2["RMS & Peak Envelopes"]
        F2 --> G2["VAD & Valley Split<br>(SentenceSegment)"]
    end
```

---

## 2. 주요 병목 분석 (왜 Android가 느렸는가?)

1. **디코딩 출력 데이터량 차이 (자동 하드웨어 리샘플링 부재)**
   - **iOS**: `AVAssetReaderTrackOutput`에 원하는 출력 포맷(8kHz/12kHz, Mono, Float32)을 지정하면 CoreAudio C 레벨에서 디코딩과 동시에 다운샘플링되어 나옴.
   - **Android**: `MediaCodec`은 원본(44.1k/48k Stereo 16bit)으로만 출력. 수억 바이트의 원본 PCM이 JVM 레벨로 그대로 유입됨.
2. **단위 샘플 함수 호출 및 분기 오버헤드 (`Framer.push`)**
   - 1시간 기준 약 **1억 6천만 개**의 다운샘플링 결과 샘플에 대해 매번 `framer.push(sample)` 메서드 호출 및 인스턴스 변수 I/O 발생.
3. **MediaCodec 루프의 불필요한 슬립/스핀 지연**
   - 버퍼 디큐 미완료 시 `timeoutUs = 2000L` (2ms) 블로킹 대기로 인한 프레임 레이턴시 누적.
4. **불필요한 힙 객체 할당**
   - 출력 버퍼 처리 시 `outBuf.slice().order(...)` 호출로 매 프레임 임시 ByteBuffer 객체 생성.
   - `maybeEmitPartial()` 매 버퍼 호출 시 중복 분기문 실행.

---

## 3. 최적화 전략 (Zero-Risk Kotlin-only)

C++/NDK 도입은 Expo CNG 및 클라우드 빌드(EAS), 아키텍처 호환성 등에서 치명적인 삽질(빌드 깨짐, ABI 파편화)을 유발하므로, **빌드 환경 변경 없이 100% 안전한 Kotlin 배치(Batch) & 인라인 최적화**를 적용했습니다.

### 적용된 핵심 최적화
1. **`FastResampler` & `Framer` 인라인 배치 연산**
   - 매 샘플마다 가상 함수 `framer.push()`를 호출하던 구조를 완전히 제거.
   - `sumSq`, `peak`, `count`를 `process()` 루프 내부의 로컬 레지스터 변수로 끌어올려 C2 JIT 컴파일러가 CPU 레지스터를 직접 활용할 수 있도록 개선.
   - 다운샘플링(`inRate > outRate`), 업샘플링(`inRate < outRate`), 동일 레이트(`inRate == outRate`) 세 경로 모두 인라인 배치 처리.
2. **MediaCodec 입출력 폴링 레이턴시 단축**
   - 출력 버퍼 디큐 타임아웃을 `2_000L` (2ms)에서 `250L` (0.25ms)로 단축하여 대기 시간 87.5% 절감.
   - `outBuf.slice().order(...)` 객체 할당을 제거하고 `outBuf.order(nativeOrder)`로 인-플레이스 바이트 오더 설정.
   - `maybeEmitPartial()`에 `if (didEmitSecond) return` 조기 반환 가드 추가하여 이후 수만 번의 버퍼 루프에서 분기 오버헤드 제로화.
3. **`makeWaveformData` 람다 제거**
   - `FloatArray(totalCount) { ... }` 람다 초기화 대신 직접 for 루프로 채워 가비지 컬렉션 부담 제거.

---

## 4. 작업 히스토리 및 검증 결과

| 단계 | 적용 내용 | 검증 결과 | 상태 |
| :--- | :--- | :--- | :--- |
| **1. 초기 이식** | MediaExtractor + MediaCodec + FastResampler + Framer | JUnit 통과 | 기능 정상이나 iOS 대비 체감 속도 저하 |
| **2. 병목 분석** | 샘플 단위 메서드 호출(1.6억 회) 및 2ms 슬립 병목 식별 | Swift 대비 파이프라인 차이 도출 | 완료 |
| **3. Phase 1 최적화** | - `FastResampler` 루프 내 레지스터 인라인 배치 연산<br>- `timeoutUs = 250L` 단축<br>- ByteBuffer Zero-slice 적용<br>- 부분 방출 조기 반환 가드 | - **Swift Golden Vector 100% 비트 일치**<br>- 10분 오디오(26,460,000 samples) 순수 연산: **50.1ms**<br>- Full Pipeline(디코딩 모의 + 리샘플링): **72.8ms** | **적용 완료** |
| **4. 렌더링/UI 최적화** | - `PlayerProvider` 풀플레이어 확장 시 coarsePosition 동결 버그 수정<br>- `StudyWaveformBar` 버퍼링 플래핑 방어 (`isPlaying={isPlaying}`)<br>- `SpeaterTimelineView` LPF 역행 지터 방지 단조 증가 보장<br>- 태블릿 자동 윈도우 축소 (세로 20s, 가로 30s) | - **실기기(SM-T583) 60fps 부드러운 스크롤 복구**<br>- 재생 슬라이더 및 시간 실시간 갱신 확인<br>- 남은 시간/총 시간 토글 정상 동작 확인<br>- GPU 타일 렌더링 부하 50% 절감 | **적용 완료** |

### 검증 테스트 내역 (`./gradlew :speater-vad:testDebugUnitTest`)
- `matchesSwiftGoldenVectorsForValleySplit`: Swift `vDSP`와 밸리 스플릿 세그먼트 좌표 1:1 완벽 일치 통과
- `matchesSwiftGoldenVectorsAcrossSensitivities`: 감도별(NOISY, NORMAL, QUIET) 구간 검출 1:1 완벽 일치 통과
- `silenceReturnsEmptySegments`: 무음 구간 처리 통과
- `sensitivityMappingMatchesSwift`: 감도 매핑 일치 통과
- `sha256AndRoundingMatchSwift`: SHA256 해시 및 반올림(Swift bank-rounding) 일치 통과
- `timelineModelSeekGraceRejectsStaleTicks`: 타임라인 시크 레이스 컨디션 방어 통과
- `benchmarkSyntheticAudioResamplingAndFraming`: 10분 오디오 초고속 처리 벤치마크 통과

---

## 5. 안드로이드 실기기 타임라인 렌더링 & UI 연동 최적화

안드로이드 태블릿(Galaxy Tab A SM-T583) 실기기 테스트 중 파형이 뚝뚝 끊기면서 진행되고, 재생 슬라이더 및 진행 시간/남은 시간이 정상 업데이트되지 않는 현상이 발견되어 원인 분석 및 종합 해결을 진행했습니다.

### 5.1 원인 분석
1. **`PlayerProvider.tsx`의 시간 업데이트 동결 결함**:
   - `if (!isPlayerExpanded) { coarsePosRef.current = Math.floor(status.currentTime); }` 조건으로 인해 풀 플레이어 모달이 열리면(`isPlayerExpanded == true`) `coarsePositionSec`이 멈춰버려, 하위 진행 시간 텍스트가 업데이트되지 않음.
2. **`StudyWaveformBar.tsx`의 렌더 루프 플래핑(Flapping)**:
   - `isPlaying={isPlaying && !isBuffering}`으로 넘기면서, ExoPlayer 스트리밍 프리페치 시 `isBuffering=true`가 순간적으로 튀어 네이티브 60fps Choreographer 애니메이션 루프가 매초 켜졌다 꺼졌다를 반복하며 화면이 심하게 끊김.
3. **`SpeaterTimelineModel.kt`의 LPF 시간 역행(Micro-jitter)**:
   - LPF 평활화 연산 시 오디오 드라이버의 미세한 시간 지터로 인해 `newTime`이 순간적으로 이전 프레임보다 뒤로 밀리는 현상 발생.
4. **태블릿 윈도우 시간 과다 (세로 40s, 가로 60s)**:
   - 한 화면에 최대 15개 이상의 문장 세그먼트가 몰려 세그먼트 가독성이 떨어지고, UI 스레드에서 생성해야 하는 타일 캐시(10초 단위 비트맵) 수가 늘어나 구형 태블릿에서 GPU/메모리 부하 유발.

### 5.2 해결 조치 및 개선 결과
1. **실시간 위치 갱신 파이프라인 단일화**:
   - `PlayerProvider`의 `updateInterval`을 80ms로 단축하고 `coarsePosRef` 갱신 가드를 제거.
   - `PlayerProgressBar`에 `LiveDurationOrRemainingText`를 도입하여 실시간 시간 경과 및 남은 시간 토글(`-XX:XX`)을 초 단위로 끊김 없이 렌더링.
2. **Choreographer vsync 렌더 루프 안정화**:
   - `StudyWaveformBar`에 `isPlaying={isPlaying}`을 직접 전달하여 ExoPlayer 내부 버퍼링 플래그에 의해 렌더 루프가 중단되지 않도록 보호.
   - Kotlin `SpeaterTimelineModel`에서 `max(projected, smoothed)`를 적용하여 재생 중 시간 축의 단조 증가(Monotonic Progression) 보장 및 역행 지터 원천 차단.
3. **태블릿 파형 가시 시간(Window Duration) 최적화**:
   - 태블릿 자동값을 **세로 20초 / 가로 30초**로 슬림화.
   - 1개 세그먼트당 가로 픽셀이 2배 확보되어 음성 구간 파형과 텍스트 가독성이 극대화되고, 타일 렌더링 오버헤드가 절반으로 감소.

---

## 6. 구간 이동(Segment Navigation) 및 React 고주파 렌더 루프 결함 해결

안드로이드 실기기에서 `|◀` / `▶|` 구간 이동 버튼 및 파형 세그먼트 직접 탭 시 구간 이동이 동작하지 않던 문제와 LogBox 에러를 해결했습니다.

### 6.1 원인 분석
1. **React `Maximum update depth exceeded` 무한 루프**:
   - `PlayerProvider.tsx`에서 풀 플레이어 확장 시 `coarsePositionSec = status.currentTime`으로 변경되어 매 80ms마다 `PlayerContext`의 `value`가 새로 생성됨.
   - 이로 인해 하위 20개 이상의 컴포넌트와 훅들이 초당 12회 이상 re-render되며, `usePlayerQueue`의 DB 저장 effect 및 `useEvent`와 맞물려 React 무한 업데이트 한도(Maximum update depth exceeded) 초과 에러 발생.
   - 화면 하단에 에러 배너(LogBox)가 올라와 하단 제어 독의 터치 입력을 차단하고 UI가 먹통이 됨.
2. **`useVadStepNavigation.ts`의 시간 동기화 비동기 레이스**:
   - `stepNextSegment` 및 `stepPreviousOrRestartSegment` 실행 시 `seekExact(target)`을 호출하지만, `latestTimeRef.current`를 즉시 목표 시간으로 갱신하지 않고 비동기 `status.currentTime` 이벤트 수신에만 의존함.
   - 이로 인해 사용자가 연속 탭하거나 pause 상태에서 탭할 때 이전 시간 기준으로 다시 계산되어 다음 구간으로 넘어가지 못함.
3. **`SpeaterTimelineView.kt`의 터치 슬롭(Touch Slop) 과민 버그**:
   - `onTouchEvent`의 `dist >= 5f`(5dp) 조건이 너무 작아, 태블릿 화면에서 파형 세그먼트 박스를 손가락으로 탭할 때 발생하는 3~5dp의 미세한 접촉면 흔들림만으로 `isScrubbing = true`로 전환됨.
   - `ACTION_UP` 시 `handleTap` 대신 `handleDragEnded`가 호출되어 탭한 세그먼트로 이동하지 못하고 현재 위치 근처로 튕겨버림.

### 6.2 해결 조치 및 개선 결과
1. **Context 고주파 재생성 격리 & 전용 훅 분리**:
   - `PlayerProvider.tsx`의 `coarsePositionSec`을 1Hz 정수 초(`Math.floor(status.currentTime)`)로 환원하여 `PlayerContext`의 불필요한 고주파 재렌더링 원천 차단.
   - 실시간 고주파수(80ms) 위치 추적이 필요한 컴포넌트(`PlayerProgressBar`, `StudyWaveformBar`)는 `usePlayerPosition()`(`PlayerPositionContext`)을 통해서만 구독하도록 격리.
   - `usePlayerQueue.ts`에서 `status.currentTime`을 `currentTimeRef`로 감싸고 5초 단위 버킷(`Math.floor(currentTime / 5)`)으로 effect 실행 빈도를 대폭 감소시켜 불필요한 SQLite DB 쓰기 및 리액트 루프 제거.
2. **`useVadStepNavigation` 상태 동기 갱신**:
   - `stepNextSegment` 및 `stepPreviousOrRestartSegment` 실행 시 목표 세그먼트의 시작 시간으로 `latestTimeRef.current = targetTime;` 및 `lockedSegmentIdxRef.current = targetIdx;`를 즉시 동기 반영.
   - 네이티브 seek 완료 전 연속 탭 시에도 정확한 n+1번째 세그먼트로의 전진/후진을 보장.
3. **`SpeaterTimelineView.kt` 터치 슬롭 안정화**:
   - 단순 거리(`hypot`) 대신 가로 이동이 세로 이동을 압도하고 touch slop을 넘는 경우(`abs(dx) >= 12f && abs(dx) > abs(dy) * 1.2f`)에만 스크러빙으로 판정하도록 수정.
   - 파형 세그먼트 박스를 가볍게 탭하면 `handleTap(xDp)`가 안정적으로 호출되어 즉시 해당 세그먼트로 정확히 점프(`seekTo`).
