"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isSpeaterVadSupported = void 0;
exports.analyzeAudioAsync = analyzeAudioAsync;
exports.resegmentAsync = resegmentAsync;
exports.getCachedSegmentsAsync = getCachedSegmentsAsync;
exports.hasCachedWaveform = hasCachedWaveform;
exports.cancelAnalysis = cancelAnalysis;
exports.clearVadCacheAsync = clearVadCacheAsync;
exports.addPartialSegmentsListener = addPartialSegmentsListener;
exports.SpeaterTimelineView = SpeaterTimelineView;
const react_1 = __importDefault(require("react"));
const react_native_1 = require("react-native");
const expo_modules_core_1 = require("expo-modules-core");
let cachedModule;
let cachedView;
const isNativePlatform = () => react_native_1.Platform.OS === 'ios' || react_native_1.Platform.OS === 'android';
function getNativeModule() {
    if (!isNativePlatform())
        return null;
    if (cachedModule !== undefined)
        return cachedModule;
    try {
        cachedModule = (0, expo_modules_core_1.requireNativeModule)('SpeaterVad');
    }
    catch {
        cachedModule = null;
    }
    return cachedModule;
}
function getNativeView() {
    if (!isNativePlatform())
        return null;
    if (cachedView !== undefined)
        return cachedView;
    try {
        cachedView = (0, expo_modules_core_1.requireNativeViewManager)('SpeaterVad', 'SpeaterTimelineView');
    }
    catch {
        cachedView = null;
    }
    return cachedView;
}
const isSpeaterVadSupported = () => isNativePlatform() && getNativeModule() != null;
exports.isSpeaterVadSupported = isSpeaterVadSupported;
async function analyzeAudioAsync(localUri, mediaKey, sensitivity = 'normal', targetDuration = 3.0) {
    const mod = getNativeModule();
    if (!mod)
        return null;
    return mod.analyzeAudioAsync(localUri, mediaKey, sensitivity, targetDuration);
}
async function resegmentAsync(mediaKey, sensitivity = 'normal', targetDuration = 3.0) {
    const mod = getNativeModule();
    if (!mod)
        return [];
    return mod.resegmentAsync(mediaKey, sensitivity, targetDuration);
}
async function getCachedSegmentsAsync(mediaKey, sensitivity = 'normal', targetDuration = 3.0) {
    const mod = getNativeModule();
    if (!mod)
        return null;
    return mod.getCachedSegmentsAsync(mediaKey, sensitivity, targetDuration);
}
function hasCachedWaveform(mediaKey) {
    const mod = getNativeModule();
    if (!mod)
        return false;
    try {
        return mod.hasCachedWaveform(mediaKey);
    }
    catch {
        return false;
    }
}
function cancelAnalysis(mediaKey) {
    const mod = getNativeModule();
    if (!mod)
        return;
    try {
        mod.cancelAnalysis(mediaKey ?? null);
    }
    catch {
        // ignore
    }
}
async function clearVadCacheAsync() {
    const mod = getNativeModule();
    if (!mod)
        return;
    await mod.clearCacheAsync();
}
function addPartialSegmentsListener(listener) {
    const mod = getNativeModule();
    if (!mod || typeof mod.addListener !== 'function')
        return null;
    return mod.addListener('onPartialSegments', listener);
}
function SpeaterTimelineView(props) {
    const NativeView = getNativeView();
    if (!NativeView) {
        return react_1.default.createElement(react_native_1.View, { style: props.style });
    }
    return react_1.default.createElement(NativeView, props);
}
