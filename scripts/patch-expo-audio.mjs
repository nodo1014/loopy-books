import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const expoAudioDir = path.join(rootDir, 'node_modules', 'expo-audio');

if (!fs.existsSync(expoAudioDir)) {
  process.exit(0);
}

function patchFile(relPath, replacements) {
  const fullPath = path.join(expoAudioDir, relPath);
  if (!fs.existsSync(fullPath)) {
    console.warn(`[patch-expo-audio] Missing file: ${relPath}`);
    return;
  }

  let content = fs.readFileSync(fullPath, 'utf8');
  let changed = false;

  for (const { marker, find, replace } of replacements) {
    if (content.includes(marker)) {
      continue;
    }
    if (!content.includes(find)) {
      console.warn(`[patch-expo-audio] Target not found in ${relPath} for marker: ${marker}`);
      continue;
    }
    content = content.replace(find, replace);
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(fullPath, content, 'utf8');
    console.log(`[patch-expo-audio] Patched ${relPath}`);
  }
}

patchFile('expo-module.config.json', [
  {
    marker: '"modules": ["expo.modules.audio.AudioModule"]\n  }',
    find: `  "android": {
    "modules": ["expo.modules.audio.AudioModule"],
    "publication": {
      "groupId": "expo.modules.audio",
      "artifactId": "expo.modules.audio",
      "repository": "local-maven-repo"
    }
  }`,
    replace: `  "android": {
    "modules": ["expo.modules.audio.AudioModule"]
  }`,
  },
]);

patchFile('ios/AudioModule.swift', [
  {
    marker: 'self.activateSessionSyncIfNeeded(for: player)',
    find: `      Function("play") { player in
        guard self.canStartPlayback() else {
          return
        }
        let rate = player.currentRate > 0 ? player.currentRate : 1.0
        player.play(at: rate)
        self.activateSession(for: player)
      }`,
    replace: `      Function("play") { player in
        guard self.canStartPlayback() else {
          return
        }
        self.activateSessionSyncIfNeeded(for: player)
        let rate = player.currentRate > 0 ? player.currentRate : 1.0
        player.play(at: rate)
      }`,
  },
  {
    marker: 'DispatchQueue.main.async {\n          self.resumeInterruptedPlayers()\n        }',
    find: `      if options.contains(.shouldResume) {
        self.resumeInterruptedPlayers()
      }`,
    replace: `      if options.contains(.shouldResume) {
        DispatchQueue.main.async {
          self.resumeInterruptedPlayers()
        }
      }`,
  },
  {
    marker: 'private func activateSessionSyncIfNeeded(for player: AudioPlayer)',
    find: '  private func activateSession(for player: AudioPlayer) {',
    replace: `  private func activateSessionSyncIfNeeded(for player: AudioPlayer) {
    let playerId = player.id
    let shouldKeepSessionActive = player.keepAudioSessionActive
    sessionQueue.sync {
      guard self.audioEnabled.withLock({ $0 }) else {
        return
      }

      let didRegisterActivityKeeper = shouldKeepSessionActive && self.registerAudioSessionActivityKeeper(playerId)
      guard !self.sessionIsActive else {
        return
      }
      if !self.applySessionActive(true), didRegisterActivityKeeper {
        self.audioSessionActivityKeepers.remove(playerId)
      }
    }
  }

  private func activateSession(for player: AudioPlayer) {`,
  },
]);

patchFile('ios/AudioPlayer.swift', [
  {
    marker: '#if os(iOS)\nimport UIKit\n#endif',
    find: `import ExpoModulesCore
import Combine`,
    replace: `import ExpoModulesCore
import Combine
#if os(iOS)
import UIKit
#endif`,
  },
  {
    marker: 'private var stalledObserver: NSObjectProtocol?',
    find: `  private var timeToken: Any?
  private var cancellables = Set<AnyCancellable>()
  private var endObserver: NSObjectProtocol?`,
    replace: `  private var timeToken: Any?
  private var cancellables = Set<AnyCancellable>()
  private var endObserver: NSObjectProtocol?
  private var stalledObserver: NSObjectProtocol?
  private var failedToEndObserver: NSObjectProtocol?
  private var lastNowPlayingUpdateAt: CFTimeInterval = 0
  #if os(iOS)
  private var backgroundTransitionTaskId: UIBackgroundTaskIdentifier = .invalid
  #endif`,
  },
  {
    marker: 'func updateStatus(with dict: [String: Any], updateNowPlaying: Bool = true)',
    find: `  func updateStatus(with dict: [String: Any]) {
    // Reading currentTime waits on the player's lock while a source swap pauses it.
    var arguments = currentStatus(knownCurrentTime: dict["currentTime"] as? Double)
    arguments.merge(dict) { _, new in
      new
    }
    self.emit(event: AudioConstants.playbackStatus, payload: arguments)

    if isActiveForLockScreen {
      MediaController.shared.updateNowPlayingInfo(for: self)
    }
  }`,
    replace: `  func updateStatus(with dict: [String: Any], updateNowPlaying: Bool = true) {
    // Reading currentTime waits on the player's lock while a source swap pauses it.
    var arguments = currentStatus(knownCurrentTime: dict["currentTime"] as? Double)
    arguments.merge(dict) { _, new in
      new
    }
    self.emit(event: AudioConstants.playbackStatus, payload: arguments)

    if isActiveForLockScreen {
      let now = CACurrentMediaTime()
      if updateNowPlaying || (now - lastNowPlayingUpdateAt) >= 5.0 {
        lastNowPlayingUpdateAt = now
        MediaController.shared.updateNowPlayingInfo(for: self)
      }
    }
  }`,
  },
  {
    marker: 'ref.publisher(for: \\.timeControlStatus)',
    find: `        if self.samplingEnabled && self.isLoaded {
          self.uninstallTap()
          self.installTap()
        }
      }
      .store(in: &cancellables)
  }`,
    replace: `        if self.samplingEnabled && self.isLoaded {
          self.uninstallTap()
          self.installTap()
        }
      }
      .store(in: &cancellables)

    ref.publisher(for: \\.timeControlStatus)
      .removeDuplicates()
      .dropFirst()
      .sink { [weak self] newStatus in
        guard let self else {
          return
        }
        if newStatus == .playing {
          self.endShortBackgroundTask()
        }
        self.updateStatus(with: [:])
      }
      .store(in: &cancellables)
  }`,
  },
  {
    marker: 'endShortBackgroundTask()\n    cancellables.removeAll()',
    find: `    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
      self.endObserver = nil
    }
    cancellables.removeAll()`,
    replace: `    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
      self.endObserver = nil
    }
    if let stalledObserver {
      NotificationCenter.default.removeObserver(stalledObserver)
      self.stalledObserver = nil
    }
    if let failedToEndObserver {
      NotificationCenter.default.removeObserver(failedToEndObserver)
      self.failedToEndObserver = nil
    }
    endShortBackgroundTask()
    cancellables.removeAll()`,
  },
  {
    marker: 'private func beginShortBackgroundTask()',
    find: `  private func addPlaybackEndNotification() {
    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
    }

    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime,
      object: nil,
      queue: nil
    ) { [weak self] notification in
      guard let self,
        let finishedItem = notification.object as? AVPlayerItem else {
        return
      }

      guard let queuePlayer = self.ref as? AVQueuePlayer,
        finishedItem == queuePlayer.currentItem || queuePlayer.items().contains(finishedItem) else {
        return
      }

      if !self.isLooping {
        let currentTime = finishedItem.duration.seconds
        self.updateStatus(with: [
          "playing": false,
          "currentTime": currentTime.isNaN ? 0.0 : currentTime,
          "didJustFinish": true
        ])
        self.onPlaybackComplete?()
      }
    }
  }

  private func registerTimeObserver() {
    if let timeToken {
      ref.removeTimeObserver(timeToken)
    }

    let updateInterval = interval / 1000
    let interval = CMTime(seconds: updateInterval, preferredTimescale: CMTimeScale(NSEC_PER_SEC))

    timeToken = ref.addPeriodicTimeObserver(forInterval: interval, queue: nil) { [weak self] time in
      guard let self else {
        return
      }

      self.updateStatus(with: [
        "currentTime": time.seconds
      ])
    }
  }

  var volume: Float {
    get { ref.volume }
    set { ref.volume = newValue }
  }

  func pause() {
    ref.pause()
  }

  func resumePlayback() {
    ref.play()
  }`,
    replace: `  private func beginShortBackgroundTask() {
    #if os(iOS)
    DispatchQueue.main.async { [weak self] in
      guard let self, self.backgroundTransitionTaskId == .invalid else {
        return
      }
      self.backgroundTransitionTaskId = UIApplication.shared.beginBackgroundTask(withName: "ExpoAudioTransition") { [weak self] in
        self?.endShortBackgroundTask()
      }
    }
    #endif
  }

  private func endShortBackgroundTask() {
    #if os(iOS)
    DispatchQueue.main.async { [weak self] in
      guard let self, self.backgroundTransitionTaskId != .invalid else {
        return
      }
      UIApplication.shared.endBackgroundTask(self.backgroundTransitionTaskId)
      self.backgroundTransitionTaskId = .invalid
    }
    #endif
  }

  private func addPlaybackEndNotification() {
    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
    }
    if let stalledObserver {
      NotificationCenter.default.removeObserver(stalledObserver)
    }
    if let failedToEndObserver {
      NotificationCenter.default.removeObserver(failedToEndObserver)
    }

    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime,
      object: nil,
      queue: nil
    ) { [weak self] notification in
      guard let self,
        let finishedItem = notification.object as? AVPlayerItem else {
        return
      }

      guard let queuePlayer = self.ref as? AVQueuePlayer,
        finishedItem == queuePlayer.currentItem || queuePlayer.items().contains(finishedItem) else {
        return
      }

      if !self.isLooping {
        self.beginShortBackgroundTask()
        let currentTime = finishedItem.duration.seconds
        self.updateStatus(with: [
          "playing": false,
          "currentTime": currentTime.isNaN ? 0.0 : currentTime,
          "didJustFinish": true
        ])
        self.onPlaybackComplete?()
      }
    }

    stalledObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemPlaybackStalled,
      object: nil,
      queue: .main
    ) { [weak self] notification in
      guard let self,
        let stalledItem = notification.object as? AVPlayerItem,
        stalledItem == self.ref.currentItem else {
        return
      }
      self.beginShortBackgroundTask()
      self.updateStatus(with: [
        "isBuffering": true
      ])
      DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { [weak self] in
        guard let self,
          self.ref.currentItem == stalledItem,
          self.ref.timeControlStatus == .waitingToPlayAtSpecifiedRate else {
          return
        }
        self.ref.playImmediately(atRate: self.effectiveRate)
      }
    }

    failedToEndObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemFailedToPlayToEndTime,
      object: nil,
      queue: .main
    ) { [weak self] notification in
      guard let self,
        let failedItem = notification.object as? AVPlayerItem,
        failedItem == self.ref.currentItem else {
        return
      }
      self.beginShortBackgroundTask()
      let error = notification.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error
      self.updateStatus(with: [
        "playing": false,
        "error": error?.localizedDescription ?? "Playback failed to play to end"
      ])
    }
  }

  private func registerTimeObserver() {
    if let timeToken {
      ref.removeTimeObserver(timeToken)
    }

    let updateInterval = interval / 1000
    let interval = CMTime(seconds: updateInterval, preferredTimescale: CMTimeScale(NSEC_PER_SEC))

    timeToken = ref.addPeriodicTimeObserver(forInterval: interval, queue: nil) { [weak self] time in
      guard let self else {
        return
      }

      self.updateStatus(
        with: [
          "currentTime": time.seconds
        ],
        updateNowPlaying: false
      )
    }
  }

  var volume: Float {
    get { ref.volume }
    set { ref.volume = newValue }
  }

  func pause() {
    ref.pause()
    updateStatus(with: ["playing": false])
  }

  func resumePlayback() {
    play(at: effectiveRate)
  }`,
  },
]);

patchFile('android/src/main/java/expo/modules/audio/AudioPlayer.kt', [
  {
    marker: '.setWakeMode(C.WAKE_MODE_NETWORK)',
    find: `) : BaseAudioPlayer(
  player = ExoPlayer.Builder(context)
    .setLooper(context.mainLooper)
    .setAudioAttributes(AudioAttributes.DEFAULT, false)
    .setHandleAudioBecomingNoisy(true)`,
    replace: `) : BaseAudioPlayer(
  player = ExoPlayer.Builder(context)
    .setLooper(context.mainLooper)
    .setAudioAttributes(
      AudioAttributes.Builder()
        .setUsage(C.USAGE_MEDIA)
        .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
        .build(),
      false
    )
    .setWakeMode(C.WAKE_MODE_NETWORK)
    .setHandleAudioBecomingNoisy(true)`,
  },
]);

patchFile('android/src/main/java/expo/modules/audio/AudioModule.kt', [
  {
    marker: '.setUsage(AudioAttributes.USAGE_MEDIA)',
    find: `        setAudioAttributes(
          AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()
        )`,
    replace: `        setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()
        )`,
  },
]);

patchFile('android/src/main/java/expo/modules/audio/service/AudioControlsService.kt', [
  {
    marker: 'if (intent?.action != SERVICE_INTERFACE) {\n        stopForeground(STOP_FOREGROUND_REMOVE)\n      }',
    find: `    if (playable == null || currentPlayer == null || context == null) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      return super.onStartCommand(intent, flags, startId)
    }`,
    replace: `    if (playable == null || currentPlayer == null || context == null) {
      if (intent?.action != SERVICE_INTERFACE) {
        stopForeground(STOP_FOREGROUND_REMOVE)
      }
      return super.onStartCommand(intent, flags, startId)
    }`,
  },
  {
    marker: 'postOrStartForegroundNotification(startInForeground = isPlaying)',
    find: `      override fun onIsPlayingChanged(isPlaying: Boolean) {
        updateSessionCustomLayout(isPlaying)
        postOrStartForegroundNotification(startInForeground = false)
      }`,
    replace: `      override fun onIsPlayingChanged(isPlaying: Boolean) {
        updateSessionCustomLayout(isPlaying)
        postOrStartForegroundNotification(startInForeground = isPlaying)
      }`,
  },
]);

patchFile('ios/AudioRecords.swift', [
  {
    marker: '@Field var delegateRemoteToJs: Bool = false',
    find: `  @Field var seekForwardIntervalSeconds: Double = 10.0
  @Field var seekBackwardIntervalSeconds: Double = 10.0
}`,
    replace: `  @Field var seekForwardIntervalSeconds: Double = 10.0
  @Field var seekBackwardIntervalSeconds: Double = 10.0
  @Field var delegateRemoteToJs: Bool = false
}`,
  },
]);

patchFile('ios/MediaController.swift', [
  {
    marker: 'func emitRemoteAction(_ action: String)',
    find: `  var supportsNextTrack: Bool { get }
  var supportsPreviousTrack: Bool { get }

  func play(at rate: Float)
  func pause()
  func nextTrack()
  func previousTrack()
}

extension LockScreenPlayable {
  var supportsNextTrack: Bool {
    false
  }

  var supportsPreviousTrack: Bool {
    false
  }

  func nextTrack() {}

  func previousTrack() {}
}`,
    replace: `  var lockScreenOptions: LockScreenOptions? { get }
  var supportsNextTrack: Bool { get }
  var supportsPreviousTrack: Bool { get }

  func play(at rate: Float)
  func pause()
  func nextTrack()
  func previousTrack()
  func emitRemoteAction(_ action: String)
}

extension LockScreenPlayable {
  var supportsNextTrack: Bool {
    false
  }

  var supportsPreviousTrack: Bool {
    false
  }

  func nextTrack() {}

  func previousTrack() {}

  func emitRemoteAction(_ action: String) {}
}`,
  },
  {
    marker: 'playable.emitRemoteAction("seekForward")',
    find: `      guard let playable = self?.activePlayable,
      let event = event as? MPSkipIntervalCommandEvent else {
        return .commandFailed
      }

      let currentTime = playable.lockScreenPlayer.currentTime()
      let seekTime = currentTime + MediaController.cmTime(seconds: event.interval)
      playable.lockScreenPlayer.seek(to: seekTime, toleranceBefore: .zero, toleranceAfter: .zero)

      return .success`,
    replace: `      guard let playable = self?.activePlayable,
      let event = event as? MPSkipIntervalCommandEvent else {
        return .commandFailed
      }

      if playable.lockScreenOptions?.delegateRemoteToJs == true {
        playable.emitRemoteAction("seekForward")
        return .success
      }

      let currentTime = playable.lockScreenPlayer.currentTime()
      let seekTime = currentTime + MediaController.cmTime(seconds: event.interval)
      playable.lockScreenPlayer.seek(to: seekTime, toleranceBefore: .zero, toleranceAfter: .zero)

      return .success`,
  },
  {
    marker: 'playable.emitRemoteAction("seekBackward")',
    find: `      guard let playable = self?.activePlayable,
      let event = event as? MPSkipIntervalCommandEvent else {
        return .commandFailed
      }

      let currentTime = playable.lockScreenPlayer.currentTime()
      let seekTime = currentTime - MediaController.cmTime(seconds: event.interval)
      playable.lockScreenPlayer.seek(to: seekTime, toleranceBefore: .zero, toleranceAfter: .zero)

      return .success`,
    replace: `      guard let playable = self?.activePlayable,
      let event = event as? MPSkipIntervalCommandEvent else {
        return .commandFailed
      }

      if playable.lockScreenOptions?.delegateRemoteToJs == true {
        playable.emitRemoteAction("seekBackward")
        return .success
      }

      let currentTime = playable.lockScreenPlayer.currentTime()
      let seekTime = currentTime - MediaController.cmTime(seconds: event.interval)
      playable.lockScreenPlayer.seek(to: seekTime, toleranceBefore: .zero, toleranceAfter: .zero)

      return .success`,
  },
]);

patchFile('ios/AudioPlayer.swift', [
  {
    marker: 'var supportsNextTrack: Bool {\n    lockScreenOptions?.showNextTrack == true',
    find: `  func setActiveForLockScreen(_ active: Bool = true, metadata: Metadata? = nil, options: LockScreenOptions?) {`,
    replace: `  var supportsNextTrack: Bool {
    lockScreenOptions?.showNextTrack == true
  }

  var supportsPreviousTrack: Bool {
    lockScreenOptions?.showPreviousTrack == true
  }

  func nextTrack() {
    emitRemoteAction("next")
  }

  func previousTrack() {
    emitRemoteAction("previous")
  }

  func emitRemoteAction(_ action: String) {
    self.emit(event: "remoteAction", payload: ["action": action])
  }

  func setActiveForLockScreen(_ active: Bool = true, metadata: Metadata? = nil, options: LockScreenOptions?) {`,
  },
]);

patchFile('android/src/main/java/expo/modules/audio/AudioRecords.kt', [
  {
    marker: '@Field val delegateRemoteToJs: Boolean = false',
    find: `  @Field val seekForwardIntervalSeconds: Double = 10.0,
  @Field val seekBackwardIntervalSeconds: Double = 10.0
) : Record`,
    replace: `  @Field val seekForwardIntervalSeconds: Double = 10.0,
  @Field val seekBackwardIntervalSeconds: Double = 10.0,
  @Field val delegateRemoteToJs: Boolean = false
) : Record`,
  },
]);

patchFile('android/src/main/java/expo/modules/audio/LockScreenPlayable.kt', [
  {
    marker: 'fun emitRemoteAction(action: String) = Unit',
    find: `  fun nextTrack() = Unit

  fun previousTrack() = Unit`,
    replace: `  fun nextTrack() = Unit

  fun previousTrack() = Unit

  fun emitRemoteAction(action: String) = Unit`,
  },
]);

patchFile('android/src/main/java/expo/modules/audio/AudioPlayer.kt', [
  {
    marker: 'override fun emitRemoteAction(action: String)',
    find: `  override var lockScreenOptions: AudioLockScreenOptions? = null`,
    replace: `  override var lockScreenOptions: AudioLockScreenOptions? = null

  override val supportsNextTrack: Boolean
    get() = lockScreenOptions?.showNextTrack == true

  override val supportsPreviousTrack: Boolean
    get() = lockScreenOptions?.showPreviousTrack == true

  override fun nextTrack() {
    emitRemoteAction("next")
  }

  override fun previousTrack() {
    emitRemoteAction("previous")
  }

  override fun emitRemoteAction(action: String) {
    emit("remoteAction", mapOf("action" to action))
  }`,
  },
]);

patchFile('android/src/main/java/expo/modules/audio/service/AudioControlsService.kt', [
  {
    marker: 'if (options?.delegateRemoteToJs == true) {\n          playable.emitRemoteAction("seekForward")',
    find: `      override fun seekForward() {
        seekTo(currentPosition + forwardMs)
      }

      override fun seekBack() {
        seekTo((currentPosition - backwardMs).coerceAtLeast(0))
      }

      override fun getAvailableCommands(): Player.Commands {
        val commands = super.getAvailableCommands().buildUpon()
        if (isLive) {
          commands.remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
        }
        return commands.build()
      }`,
    replace: `      override fun seekForward() {
        if (options?.delegateRemoteToJs == true) {
          playable.emitRemoteAction("seekForward")
          return
        }
        seekTo(currentPosition + forwardMs)
      }

      override fun seekBack() {
        if (options?.delegateRemoteToJs == true) {
          playable.emitRemoteAction("seekBackward")
          return
        }
        seekTo((currentPosition - backwardMs).coerceAtLeast(0))
      }

      override fun seekToNext() {
        if (options?.delegateRemoteToJs == true && playable.supportsNextTrack) {
          playable.nextTrack()
          return
        }
        super.seekToNext()
      }

      override fun seekToNextMediaItem() {
        if (options?.delegateRemoteToJs == true && playable.supportsNextTrack) {
          playable.nextTrack()
          return
        }
        super.seekToNextMediaItem()
      }

      override fun seekToPrevious() {
        if (options?.delegateRemoteToJs == true && playable.supportsPreviousTrack) {
          playable.previousTrack()
          return
        }
        super.seekToPrevious()
      }

      override fun seekToPreviousMediaItem() {
        if (options?.delegateRemoteToJs == true && playable.supportsPreviousTrack) {
          playable.previousTrack()
          return
        }
        super.seekToPreviousMediaItem()
      }

      override fun getAvailableCommands(): Player.Commands {
        val commands = super.getAvailableCommands().buildUpon()
        if (options?.delegateRemoteToJs == true) {
          commands.add(Player.COMMAND_SEEK_FORWARD)
          commands.add(Player.COMMAND_SEEK_BACK)
          if (playable.supportsNextTrack) {
            commands.add(Player.COMMAND_SEEK_TO_NEXT)
            commands.add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
          }
          if (playable.supportsPreviousTrack) {
            commands.add(Player.COMMAND_SEEK_TO_PREVIOUS)
            commands.add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
          }
        }
        if (isLive) {
          commands.remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
        }
        return commands.build()
      }`,
  },
  {
    marker: 'if (currentOptions?.delegateRemoteToJs == true) {\n      playable.emitRemoteAction("seekForward")',
    find: `  fun seekForward() {
    currentPlayable?.player?.let { player ->
      val intervalMs = seekIntervalMs(currentOptions?.seekForwardIntervalSeconds)
      player.seekTo(player.currentPosition + intervalMs)
    }
  }

  fun seekBackward() {
    currentPlayable?.player?.let { player ->
      val intervalMs = seekIntervalMs(currentOptions?.seekBackwardIntervalSeconds)
      player.seekTo((player.currentPosition - intervalMs).coerceAtLeast(0))
    }
  }`,
    replace: `  fun seekForward() {
    val playable = currentPlayable ?: return
    if (currentOptions?.delegateRemoteToJs == true) {
      playable.emitRemoteAction("seekForward")
      return
    }
    val intervalMs = seekIntervalMs(currentOptions?.seekForwardIntervalSeconds)
    playable.player.seekTo(playable.player.currentPosition + intervalMs)
  }

  fun seekBackward() {
    val playable = currentPlayable ?: return
    if (currentOptions?.delegateRemoteToJs == true) {
      playable.emitRemoteAction("seekBackward")
      return
    }
    val intervalMs = seekIntervalMs(currentOptions?.seekBackwardIntervalSeconds)
    playable.player.seekTo((playable.player.currentPosition - intervalMs).coerceAtLeast(0))
  }`,
  },
]);

patchFile('src/AudioConstants.ts', [
  {
    marker: 'delegateRemoteToJs?: boolean;',
    find: `  seekBackwardIntervalSeconds?: number;
};`,
    replace: `  seekBackwardIntervalSeconds?: number;
  delegateRemoteToJs?: boolean;
};`,
  },
]);

patchFile('build/AudioConstants.d.ts', [
  {
    marker: 'delegateRemoteToJs?: boolean;',
    find: `    seekBackwardIntervalSeconds?: number;
};`,
    replace: `    seekBackwardIntervalSeconds?: number;
    delegateRemoteToJs?: boolean;
};`,
  },
]);

patchFile('src/MediaSessionController.web.ts', [
  {
    marker: "emit?: (eventName: string, payload: { action: string }) => void;",
    find: `interface MediaSessionPlayer {
  play(): void;
  pause(): void;
  seekTo(seconds: number): Promise<void>;
  next?(): void;
  previous?(): void;`,
    replace: `interface MediaSessionPlayer {
  play(): void;
  pause(): void;
  seekTo(seconds: number): Promise<void>;
  next?(): void;
  previous?(): void;
  emit?: (eventName: string, payload: { action: string }) => void;`,
  },
  {
    marker: "player.emit('remoteAction', { action: 'seekForward' })",
    find: `    const seekForward = (details: MediaSessionActionDetails) => {
      const skipTime = details.seekOffset ?? this.options?.seekForwardIntervalSeconds ?? 10;
      const newTime = Math.min(player.currentTime + skipTime, player.duration || 0);
      player.seekTo(newTime);
      this.updatePositionState(player);
    };

    const seekBackward = (details: MediaSessionActionDetails) => {
      const skipTime = details.seekOffset ?? this.options?.seekBackwardIntervalSeconds ?? 10;
      const newTime = Math.max(player.currentTime - skipTime, 0);
      player.seekTo(newTime);
      this.updatePositionState(player);
    };`,
    replace: `    const seekForward = (details: MediaSessionActionDetails) => {
      if (this.options?.delegateRemoteToJs === true && player.emit) {
        player.emit('remoteAction', { action: 'seekForward' });
        return;
      }
      const skipTime = details.seekOffset ?? this.options?.seekForwardIntervalSeconds ?? 10;
      const newTime = Math.min(player.currentTime + skipTime, player.duration || 0);
      player.seekTo(newTime);
      this.updatePositionState(player);
    };

    const seekBackward = (details: MediaSessionActionDetails) => {
      if (this.options?.delegateRemoteToJs === true && player.emit) {
        player.emit('remoteAction', { action: 'seekBackward' });
        return;
      }
      const skipTime = details.seekOffset ?? this.options?.seekBackwardIntervalSeconds ?? 10;
      const newTime = Math.max(player.currentTime - skipTime, 0);
      player.seekTo(newTime);
      this.updatePositionState(player);
    };`,
  },
  {
    marker: "player.emit('remoteAction', { action: 'next' })",
    find: `    if (this.options?.showNextTrack === true && player.next) {
      this._setHandler('nexttrack', () => {
        player.next?.();
        this.updatePositionState(player);
      });
    } else {
      this._setHandler('nexttrack', null);
    }

    if (this.options?.showPreviousTrack === true && player.previous) {
      this._setHandler('previoustrack', () => {
        player.previous?.();
        this.updatePositionState(player);
      });
    } else {
      this._setHandler('previoustrack', null);
    }`,
    replace: `    if (
      this.options?.showNextTrack === true &&
      (player.next || (this.options?.delegateRemoteToJs === true && player.emit))
    ) {
      this._setHandler('nexttrack', () => {
        if (this.options?.delegateRemoteToJs === true && player.emit) {
          player.emit('remoteAction', { action: 'next' });
          return;
        }
        player.next?.();
        this.updatePositionState(player);
      });
    } else {
      this._setHandler('nexttrack', null);
    }

    if (
      this.options?.showPreviousTrack === true &&
      (player.previous || (this.options?.delegateRemoteToJs === true && player.emit))
    ) {
      this._setHandler('previoustrack', () => {
        if (this.options?.delegateRemoteToJs === true && player.emit) {
          player.emit('remoteAction', { action: 'previous' });
          return;
        }
        player.previous?.();
        this.updatePositionState(player);
      });
    } else {
      this._setHandler('previoustrack', null);
    }`,
  },
]);

patchFile('build/MediaSessionController.web.js', [
  {
    marker: "player.emit('remoteAction', { action: 'seekForward' })",
    find: `        const seekForward = (details)=>{
            const skipTime = details.seekOffset ?? this.options?.seekForwardIntervalSeconds ?? 10;
            const newTime = Math.min(player.currentTime + skipTime, player.duration || 0);
            player.seekTo(newTime);
            this.updatePositionState(player);
        };
        const seekBackward = (details)=>{
            const skipTime = details.seekOffset ?? this.options?.seekBackwardIntervalSeconds ?? 10;
            const newTime = Math.max(player.currentTime - skipTime, 0);
            player.seekTo(newTime);
            this.updatePositionState(player);
        };`,
    replace: `        const seekForward = (details)=>{
            if (this.options?.delegateRemoteToJs === true && player.emit) {
                player.emit('remoteAction', { action: 'seekForward' });
                return;
            }
            const skipTime = details.seekOffset ?? this.options?.seekForwardIntervalSeconds ?? 10;
            const newTime = Math.min(player.currentTime + skipTime, player.duration || 0);
            player.seekTo(newTime);
            this.updatePositionState(player);
        };
        const seekBackward = (details)=>{
            if (this.options?.delegateRemoteToJs === true && player.emit) {
                player.emit('remoteAction', { action: 'seekBackward' });
                return;
            }
            const skipTime = details.seekOffset ?? this.options?.seekBackwardIntervalSeconds ?? 10;
            const newTime = Math.max(player.currentTime - skipTime, 0);
            player.seekTo(newTime);
            this.updatePositionState(player);
        };`,
  },
  {
    marker: "player.emit('remoteAction', { action: 'next' })",
    find: `        if (this.options?.showNextTrack === true && player.next) {
            this._setHandler('nexttrack', ()=>{
                player.next?.();
                this.updatePositionState(player);
            });
        } else {
            this._setHandler('nexttrack', null);
        }
        if (this.options?.showPreviousTrack === true && player.previous) {
            this._setHandler('previoustrack', ()=>{
                player.previous?.();
                this.updatePositionState(player);
            });
        } else {
            this._setHandler('previoustrack', null);
        }`,
    replace: `        if (this.options?.showNextTrack === true && (player.next || (this.options?.delegateRemoteToJs === true && player.emit))) {
            this._setHandler('nexttrack', ()=>{
                if (this.options?.delegateRemoteToJs === true && player.emit) {
                    player.emit('remoteAction', { action: 'next' });
                    return;
                }
                player.next?.();
                this.updatePositionState(player);
            });
        } else {
            this._setHandler('nexttrack', null);
        }
        if (this.options?.showPreviousTrack === true && (player.previous || (this.options?.delegateRemoteToJs === true && player.emit))) {
            this._setHandler('previoustrack', ()=>{
                if (this.options?.delegateRemoteToJs === true && player.emit) {
                    player.emit('remoteAction', { action: 'previous' });
                    return;
                }
                player.previous?.();
                this.updatePositionState(player);
            });
        } else {
            this._setHandler('previoustrack', null);
        }`,
  },
]);
