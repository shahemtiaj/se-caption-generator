/**
 * SE Caption Generator - Frame-Accurate Timing Engine
 * 
 * Quantizes continuous timestamps into discrete After Effects frame numbers
 * based on composition frame rates (FPS). Enforces min/max frame boundaries,
 * non-overlapping intervals, and composition limits.
 */

(function (window) {
    'use strict';

    var TimingEngine = {
        SUPPORTED_FPS: [
            { label: "Auto (Comp FPS)", value: "auto" },
            { label: "23.976 fps", value: 23.976 },
            { label: "24 fps", value: 24.0 },
            { label: "25 fps", value: 25.0 },
            { label: "29.97 fps", value: 29.97 },
            { label: "30 fps", value: 30.0 },
            { label: "50 fps", value: 50.0 },
            { label: "59.94 fps", value: 59.94 },
            { label: "60 fps", value: 60.0 }
        ],

        /**
         * Resolve effective FPS given comp FPS and user setting
         */
        resolveFps: function (userFpsSetting, compFps) {
            if (userFpsSetting && userFpsSetting !== "auto") {
                var parsed = parseFloat(userFpsSetting);
                if (!isNaN(parsed) && parsed > 0) return parsed;
            }
            if (compFps && typeof compFps === 'number' && compFps > 0) {
                return compFps;
            }
            return 30.0; // fallback standard
        },

        /**
         * Convert seconds to discrete frame number
         */
        secondsToFrames: function (seconds, fps) {
            return Math.round(seconds * fps);
        },

        /**
         * Convert frame number to seconds
         */
        framesToSeconds: function (frames, fps) {
            return frames / fps;
        },

        /**
         * Quantize caption segments into frame-accurate boundaries
         * 
         * @param {Array} captions Array of caption objects from SE_SegmentationEngine
         * @param {Object} options Timing settings:
         *   - fps: number
         *   - minFrames: number (default 12)
         *   - maxFrames: number (default 60)
         *   - compDurationFrames: number (maximum frames in composition)
         *   - closeGapFrames: number (extend captions across gaps up to this many frames, 0 = off)
         *   - minGapFrames: number (minimum empty frames between captions, 0 = off)
         */
        /**
         * Gap rules between consecutive captions (frames):
         *  - closeGapFrames: gaps up to this size are closed (caption held until the
         *    next one, minus minGapFrames) so captions don't flicker. 0 = off.
         *  - minGapFrames: always leave at least this many empty frames between
         *    captions (TV / Netflix style uses 2). 0 = captions may touch.
         * A caption is never shortened below 1 frame.
         */
        applyGapRules: function (list, fps, closeGapFrames, minGapFrames) {
            var closeGap = Math.max(0, Math.round(Number(closeGapFrames) || 0));
            var minGap = Math.max(0, Math.round(Number(minGapFrames) || 0));
            for (var g = 0; g < list.length - 1; g++) {
                var cur = list[g];
                var next = list[g + 1];
                var gap = next.startFrame - cur.endFrame;

                if (closeGap > 0 && gap > minGap && gap <= closeGap) {
                    cur.endFrame = next.startFrame - minGap;
                }
                if (minGap > 0 && next.startFrame - cur.endFrame < minGap) {
                    cur.endFrame = Math.max(cur.startFrame + 1, next.startFrame - minGap);
                }
                cur.durationFrames = cur.endFrame - cur.startFrame;
                cur.endSec = this.framesToSeconds(cur.endFrame, fps);
                // Keep word timings inside the caption
                if (cur.words) {
                    for (var w = 0; w < cur.words.length; w++) {
                        var wd = cur.words[w];
                        if (wd.endFrame > cur.endFrame) wd.endFrame = cur.endFrame;
                        if (wd.startFrame >= cur.endFrame) wd.startFrame = Math.max(cur.startFrame, cur.endFrame - 1);
                    }
                }
            }
            return list;
        },

        quantizeCaptions: function (captions, options) {
            if (!captions || captions.length === 0) return [];
            var opts = options || {};
            var fps = opts.fps || 30.0;
            var minFrames = (opts.minFrames !== undefined) ? opts.minFrames : 12;
            var maxFrames = (opts.maxFrames !== undefined) ? opts.maxFrames : 60;
            var compLimitFrames = opts.compDurationFrames || Infinity;

            var quantized = [];

            for (var i = 0; i < captions.length; i++) {
                var cap = captions[i];
                var sFrame = this.secondsToFrames(cap.start, fps);
                var eFrame = this.secondsToFrames(cap.end, fps);

                // Enforce minimum frame duration
                if (eFrame - sFrame < minFrames) {
                    eFrame = sFrame + minFrames;
                }

                // Enforce maximum frame duration
                if (eFrame - sFrame > maxFrames) {
                    eFrame = sFrame + maxFrames;
                }

                // Never start before frame 0
                if (sFrame < 0) sFrame = 0;

                // Never exceed composition boundary
                if (sFrame >= compLimitFrames) {
                    break; // Caption begins outside composition
                }
                if (eFrame > compLimitFrames) {
                    eFrame = compLimitFrames;
                }

                // Avoid overlap with previous caption
                if (quantized.length > 0) {
                    var prev = quantized[quantized.length - 1];
                    if (prev.endFrame > sFrame) {
                        prev.endFrame = sFrame;
                        // Ensure previous still has at least 1 frame
                        if (prev.endFrame <= prev.startFrame) {
                            prev.endFrame = prev.startFrame + 1;
                            sFrame = prev.endFrame;
                        }
                    }
                }

                // Quantize words inside this caption for word highlighting
                var quantizedWords = [];
                if (cap.words && cap.words.length > 0) {
                    for (var w = 0; w < cap.words.length; w++) {
                        var wordObj = cap.words[w];
                        var wStartFrame = this.secondsToFrames(wordObj.start, fps);
                        var wEndFrame = this.secondsToFrames(wordObj.end, fps);

                        // Clamp word frames within parent caption frame boundaries
                        wStartFrame = Math.max(sFrame, Math.min(eFrame - 1, wStartFrame));
                        wEndFrame = Math.max(wStartFrame + 1, Math.min(eFrame, wEndFrame));

                        quantizedWords.push({
                            word: wordObj.word,
                            startFrame: wStartFrame,
                            endFrame: wEndFrame,
                            startSec: this.framesToSeconds(wStartFrame, fps),
                            endSec: this.framesToSeconds(wEndFrame, fps)
                        });
                    }
                }

                quantized.push({
                    index: i + 1,
                    text: cap.text,
                    textPlain: cap.textPlain,
                    startFrame: sFrame,
                    endFrame: eFrame,
                    durationFrames: eFrame - sFrame,
                    startSec: this.framesToSeconds(sFrame, fps),
                    endSec: this.framesToSeconds(eFrame, fps),
                    fps: fps,
                    words: quantizedWords
                });
            }

            this.applyGapRules(quantized, fps, opts.closeGapFrames, opts.minGapFrames);

            return quantized;
        }
    };

    window.SE_TimingEngine = TimingEngine;

})(window);
