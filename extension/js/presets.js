/**
 * SE Caption Generator - Presets and Persistent Settings Engine
 */

(function (window) {
    'use strict';

    var DEFAULT_STYLE = {
        styleSource: "ae_default", // "ae_default" (Native AE defaults), "custom"
        fontFamily: "",
        fontStyle: "Regular",
        font: "",
        fontSize: 48,
        fillColor: "#FFFFFF",
        applyStroke: true,
        strokeColor: "#000000",
        strokeWidth: 4,
        tracking: 0,
        alignment: "center", // left, center, right
        positionMode: "bottom", // legacy backwards compatibility
        textPosition: "bottom", // "top", "center", "bottom"
        layerSpacingEnabled: false,
        layerSpacing: 10,
        customX: 960,
        customY: 950,
        safeMargin: 10, // 5%, 10%, 15%, 20%
        bgBox: false,
        bgColor: "#000000",
        bgOpacity: 60,
        dropShadow: false,
        shadowColor: "#000000",
        shadowOpacity: 60,
        shadowDistance: 4,
        shadowSoftness: 12,
        highlightActiveWord: false,
        highlightColor: "#5B8CFF",
        wordAnimation: "highlight",   // "highlight" | "karaoke" | "reveal"
        animIn: "none",               // "none" | "fade" | "pop" | "slide"
        animOut: "none",              // "none" | "fade" | "shrink" | "slide"
        animFrames: 5
    };

    // One-click Timing & Line presets (frame values assume 24-30 fps footage)
    var TIMING_PRESETS = {
        reels: {
            name: "Reels / Shorts",
            values: { maxChars: 32, maxWords: 6, maxLines: 2, maxCharsPerLine: 16, maxWordsPerLine: 3,
                      lineBreakMode: "balanced", minFrames: 10, maxFrames: 60, closeGapFrames: 6, minGapFrames: 0,
                      keepStructureConsistent: true }
        },
        reels1: {
            name: "Reels 1-Line",
            values: { maxChars: 18, maxWords: 4, maxLines: 1, maxCharsPerLine: 18, maxWordsPerLine: 4,
                      lineBreakMode: "auto", minFrames: 8, maxFrames: 45, closeGapFrames: 6, minGapFrames: 0,
                      keepStructureConsistent: true }
        },
        word: {
            name: "Word by Word",
            values: { maxChars: 32, maxWords: 1, maxLines: 1, maxCharsPerLine: 0, maxWordsPerLine: 1,
                      lineBreakMode: "auto", minFrames: 6, maxFrames: 30, closeGapFrames: 4, minGapFrames: 0,
                      keepStructureConsistent: false }
        },
        youtube: {
            name: "YouTube",
            values: { maxChars: 64, maxWords: 14, maxLines: 2, maxCharsPerLine: 32, maxWordsPerLine: 7,
                      lineBreakMode: "balanced", minFrames: 18, maxFrames: 150, closeGapFrames: 8, minGapFrames: 0,
                      keepStructureConsistent: true }
        },
        tv: {
            name: "TV / Netflix",
            values: { maxChars: 84, maxWords: 20, maxLines: 2, maxCharsPerLine: 42, maxWordsPerLine: 0,
                      lineBreakMode: "bottom", minFrames: 20, maxFrames: 168, closeGapFrames: 12, minGapFrames: 2,
                      keepStructureConsistent: true }
        },
        standard: {
            name: "Standard",
            values: { maxChars: 32, maxWords: 6, maxLines: 2, maxCharsPerLine: 0, maxWordsPerLine: 5,
                      lineBreakMode: "balanced", minFrames: 12, maxFrames: 60, closeGapFrames: 0, minGapFrames: 0,
                      keepStructureConsistent: true }
        }
    };

    var PRESETS = {
        clean: {
            name: "AE Default",
            styleSource: "ae_default",
            fontFamily: "",
            fontStyle: "Regular",
            font: "",
            fontSize: 48,
            fillColor: "#FFFFFF",
            applyStroke: false,
            strokeColor: "#000000",
            strokeWidth: 0,
            tracking: 0,
            alignment: "center",
            positionMode: "bottom",
            safeMargin: 10,
            bgBox: false,
            highlightActiveWord: false,
            highlightColor: "#5B8CFF"
        },
        youtube: {
            name: "YouTube",
            styleSource: "custom",
            fontFamily: "Impact",
            fontStyle: "Regular",
            font: "Impact",
            fontSize: 54,
            fillColor: "#FFDD00",
            applyStroke: true,
            strokeColor: "#000000",
            strokeWidth: 6,
            tracking: 15,
            alignment: "center",
            positionMode: "bottom",
            safeMargin: 12,
            bgBox: false,
            highlightActiveWord: false,
            highlightColor: "#FFFFFF"
        },
        tiktok: {
            name: "TikTok",
            styleSource: "custom",
            fontFamily: "Montserrat",
            fontStyle: "Black",
            font: "Montserrat-Black",
            fontSize: 52,
            fillColor: "#FFFFFF",
            applyStroke: true,
            strokeColor: "#0A0B0E",
            strokeWidth: 6,
            tracking: 25,
            alignment: "center",
            positionMode: "center",
            safeMargin: 15,
            bgBox: true,
            bgColor: "#0D0F14",
            bgOpacity: 75,
            highlightActiveWord: true,
            highlightColor: "#00F0FF"
        },
        instagram: {
            name: "Instagram",
            styleSource: "custom",
            fontFamily: "Helvetica Neue",
            fontStyle: "Bold",
            font: "HelveticaNeue-Bold",
            fontSize: 46,
            fillColor: "#F5F7FA",
            applyStroke: false,
            strokeColor: "#000000",
            strokeWidth: 0,
            tracking: 30,
            alignment: "center",
            positionMode: "bottom",
            safeMargin: 10,
            bgBox: true,
            bgColor: "#151821",
            bgOpacity: 80,
            highlightActiveWord: false,
            highlightColor: "#FF4A70"
        },
        bold: {
            name: "Bold",
            styleSource: "custom",
            fontFamily: "Arial",
            fontStyle: "Black",
            font: "Arial-Black",
            fontSize: 60,
            fillColor: "#FFFFFF",
            applyStroke: true,
            strokeColor: "#000000",
            strokeWidth: 8,
            tracking: 10,
            alignment: "center",
            positionMode: "bottom",
            safeMargin: 10,
            bgBox: false,
            highlightActiveWord: false,
            highlightColor: "#5B8CFF"
        },
        minimal: {
            name: "Minimal",
            styleSource: "custom",
            fontFamily: "Arial",
            fontStyle: "Regular",
            font: "ArialMT",
            fontSize: 36,
            fillColor: "#ECEFF4",
            applyStroke: false,
            strokeColor: "#000000",
            strokeWidth: 0,
            tracking: 15,
            alignment: "center",
            positionMode: "bottom",
            safeMargin: 8,
            bgBox: false,
            highlightActiveWord: false,
            highlightColor: "#5B8CFF"
        },
        highlight: {
            name: "Highlight",
            styleSource: "custom",
            fontFamily: "Montserrat",
            fontStyle: "ExtraBold",
            font: "Montserrat-ExtraBold",
            fontSize: 50,
            fillColor: "#E2E8F0",
            applyStroke: true,
            strokeColor: "#0D0F14",
            strokeWidth: 5,
            tracking: 20,
            alignment: "center",
            positionMode: "bottom",
            safeMargin: 12,
            bgBox: false,
            highlightActiveWord: true,
            highlightColor: "#5B8CFF"
        }
    };

    var DEFAULT_SETTINGS = {
        // Timing & Segmentation
        maxChars: 32,
        maxWords: 6,
        minFrames: 12,
        maxFrames: 60,
        fpsSetting: "auto",
        keepStructureConsistent: true,
        maxLines: 2,
        maxCharsPerLine: 0,          // 0 = no per-line character limit
        maxWordsPerLine: 5,          // 0 = no per-line word limit
        lineBreakMode: "balanced",   // "balanced" | "auto" | "top" | "bottom"
        minPauseFrames: 8,
        closeGapFrames: 0,           // 0 = off
        minGapFrames: 0,             // 0 = captions may touch
        timingPreset: "",

        // Auto emoji (Emoji tab)
        emoji: {
            auto: false,             // add emojis after every generation
            amount: "balanced",      // "few" | "balanced" | "lots"
            size: "m",               // "s" | "m" | "l" | "xl" (x caption font size)
            position: "above",       // "above" | "right" | "below"
            anim: "pop",             // "pop" | "bounce" | "slide" | "fade" | "none"
            sync: true,              // pop on the spoken word
            "float": false,
            custom: ""               // "word = emoji" lines
        },

        // Animate tab (independent of generation)
        anim: {
            target: "selected",      // "selected" | "all_se"
            replace: true,
            preset: "smooth_fade",
            inStyle: "fade", inBy: "word", inFrames: 12, inEasing: "smooth", inOrder: "forward", inOverlap: 60,
            outStyle: "fade", outBy: "all", outFrames: 6, outEasing: "smooth", outOrder: "forward", outOverlap: 60,
            loopStyle: "none", loopBy: "char", loopIntensity: 0, loopSpeed: 1,
            syncMode: "none", syncColor: "#5B8CFF", syncPop: 115, revealStyle: "fade",
            emphEnabled: false, emphWords: "", emphNumbers: true, emphColor: "#FFD400", emphScale: 100,
            distance: 40
        },

        // Speech recognition
        modelFile: "",               // "" = bundled ggml-small.bin
        preciseTiming: true,         // DTW word alignment
        suppressNonSpeech: true,
        voiceBoost: false,
        useVad: false,
        translateToEnglish: false,
        vocabulary: "",
        workAreaOnly: false,
        syncOffsetFrames: 0,

        // AE layers
        layerNaming: "text",         // "text" | "number" | "timecode"
        collapsedCards: {},

        // Review step
        reviewBeforeCreate: false,

        // Word lists
        fillerWords: "um, uh, uhm, umm, er, erm, ah, hmm, mm, mhm",
        censorEnabled: false,
        censorWords: "",
        censorStyle: "first",        // "first" (f***) | "full" (****) | "grawlix" (#$%&) | "bleep"

        // Text formatting
        textCase: "as_spoken",       // "as_spoken" | "upper" | "lower" | "title"
        punctuationMode: "keep",     // "keep" | "basic" | "none"

        // Transcription
        transcriptionLanguage: "auto",
        language: "auto", // legacy alias
        transcriptionQuality: "best",

        // Text Position & Layout
        textPosition: "bottom", // "top", "center", "bottom"
        layerSpacingEnabled: false,
        layerSpacing: 10,

        // Advanced Filters
        removeFillerWords: true,
        normalizePunctuation: true,
        capitalizeSentences: true,
        removeRepeatedWords: true,
        preserveSpeakerWording: false,

        // AE Organization
        createCaptionFolder: true,

        // Style
        styleSource: "ae_default", // "ae_default", "custom"
        activePreset: "clean",
        style: Object.assign({}, DEFAULT_STYLE)
    };

    // Animate tab "Quick Looks" (fill the form; Apply sends them to AE)
    var BASE_LOOK = { inStyle: "none", inBy: "word", inFrames: 12, inEasing: "smooth", inOrder: "forward", inOverlap: 60,
                      outStyle: "fade", outBy: "all", outFrames: 5, outEasing: "smooth", outOrder: "forward", outOverlap: 60,
                      loopStyle: "none", syncMode: "none", emphEnabled: false };
    function look(name, sub, v) { return { name: name, sub: sub, values: Object.assign({}, BASE_LOOK, v) }; }
    var ANIM_PRESETS = {
        smooth_fade:   look("Smooth Fade", "words fade in", { inStyle: "fade", inBy: "word", inFrames: 12 }),
        pop_words:     look("Pop Words", "bouncy scale", { inStyle: "pop", inBy: "word", inFrames: 12, inEasing: "overshoot", inOverlap: 50 }),
        slide_lines:   look("Slide Up Lines", "line by line", { inStyle: "slide_up", inBy: "line", inFrames: 12, inOverlap: 40, outStyle: "slide_down", outFrames: 6 }),
        typewriter:    look("Typewriter", "character by character", { inStyle: "typewriter", inBy: "char", inFrames: 18, inEasing: "linear", outStyle: "none" }),
        blur_in:       look("Blur In", "soft focus", { inStyle: "rise_blur", inBy: "char", inFrames: 16, inEasing: "inout", inOverlap: 75, outStyle: "blur", outFrames: 6 }),
        bounce_drop:   look("Bounce Drop", "words fall & bounce", { inStyle: "drop", inBy: "word", inFrames: 18, inEasing: "bounce", inOverlap: 55 }),
        elastic_chars: look("Elastic Pop", "springy letters", { inStyle: "pop", inBy: "char", inFrames: 20, inEasing: "elastic", inOverlap: 80 }),
        decode:        look("Decode", "scrambled letters", { inStyle: "scramble", inBy: "char", inFrames: 16, inEasing: "linear", inOverlap: 70, outStyle: "fade" }),
        center_zoom:   look("Center Zoom", "from the middle out", { inStyle: "zoom", inBy: "char", inFrames: 14, inEasing: "smooth", inOrder: "center", inOverlap: 70 }),
        karaoke:       look("Karaoke", "fills as spoken", { inStyle: "fade", inBy: "all", inFrames: 4, outFrames: 4, syncMode: "karaoke" }),
        spoken_reveal: look("Spoken Reveal", "words pop when said", { inStyle: "none", outFrames: 4, syncMode: "reveal", revealStyle: "pop" }),
        active_pop:    look("Active Word Pop", "colour + scale", { inStyle: "fade", inBy: "all", inFrames: 4, outFrames: 4, syncMode: "highlight_pop", syncPop: 118 }),
        wave_title:    look("Wavy Title", "loops while visible", { inStyle: "slide_up", inBy: "char", inFrames: 14, inEasing: "overshoot", inOverlap: 75, loopStyle: "wave", loopBy: "char", loopIntensity: 6, loopSpeed: 0.8 }),
        glitch_flicker: look("Glitch", "flicker + shake", { inStyle: "scramble", inBy: "char", inFrames: 10, inEasing: "linear", inOverlap: 60, loopStyle: "shake", loopBy: "char", loopIntensity: 2, loopSpeed: 2 }),
        spin_in:       look("Spin In", "rotate & settle", { inStyle: "rotate", inBy: "word", inFrames: 14, inEasing: "overshoot", inOverlap: 50 })
    };

    var PresetsManager = {
        SETTINGS_KEY: "se_caption_settings_v1",
        CUSTOM_PRESETS_KEY: "se_caption_custom_presets_v1",

        PRESETS: PRESETS,
        DEFAULT_STYLE: DEFAULT_STYLE,
        DEFAULT_SETTINGS: DEFAULT_SETTINGS,
        TIMING_PRESETS: TIMING_PRESETS,
        ANIM_PRESETS: ANIM_PRESETS,

        _memStorage: null,
        _getStorage: function () {
            try {
                if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
                if (typeof localStorage !== 'undefined') return localStorage;
            } catch (e) {}
            if (!this._memStorage) {
                var d = {};
                this._memStorage = {
                    getItem: function (k) { return d[k] || null; },
                    setItem: function (k, v) { d[k] = String(v); },
                    removeItem: function (k) { delete d[k]; }
                };
            }
            return this._memStorage;
        },

        /**
         * Load all settings from persistent storage
         */
        loadSettings: function () {
            try {
                var storage = this._getStorage();
                var stored = storage ? storage.getItem(this.SETTINGS_KEY) : null;
                if (stored) {
                    var parsed = JSON.parse(stored);
                    var styleMerged = Object.assign({}, this.DEFAULT_STYLE, (parsed.style || {}));
                    var pos = parsed.textPosition || styleMerged.textPosition || styleMerged.positionMode || "bottom";
                    styleMerged.textPosition = pos;
                    styleMerged.positionMode = pos;
                    if (parsed.layerSpacingEnabled !== undefined) styleMerged.layerSpacingEnabled = parsed.layerSpacingEnabled;
                    if (parsed.layerSpacing !== undefined) styleMerged.layerSpacing = parsed.layerSpacing;

                    // Migrate old source types ("selected", "preset") to "ae_default"
                    var rawSource = parsed.styleSource || styleMerged.styleSource || "ae_default";
                    var styleSrc = (rawSource === "custom") ? "custom" : "ae_default";
                    styleMerged.styleSource = styleSrc;

                    var lang = parsed.transcriptionLanguage || parsed.language || "auto";

                    return Object.assign({}, this.DEFAULT_SETTINGS, parsed, {
                        styleSource: styleSrc,
                        transcriptionLanguage: lang,
                        language: lang,
                        textPosition: pos,
                        layerSpacingEnabled: (parsed.layerSpacingEnabled !== undefined) ? parsed.layerSpacingEnabled : styleMerged.layerSpacingEnabled,
                        layerSpacing: (parsed.layerSpacing !== undefined) ? parsed.layerSpacing : styleMerged.layerSpacing,
                        style: styleMerged
                    });
                }
            } catch (e) {
                console.warn("Failed to load settings:", e);
            }
            return JSON.parse(JSON.stringify(this.DEFAULT_SETTINGS));
        },

        /**
         * Save settings to storage
         */
        saveSettings: function (settings) {
            try {
                var storage = this._getStorage();
                if (storage) {
                    storage.setItem(this.SETTINGS_KEY, JSON.stringify(settings));
                }
                return true;
            } catch (e) {
                console.error("Failed to save settings:", e);
                return false;
            }
        },

        /**
         * Reset settings to factory defaults
         */
        resetSettings: function () {
            try {
                var storage = this._getStorage();
                if (storage) {
                    storage.removeItem(this.SETTINGS_KEY);
                }
                return this.loadSettings();
            } catch (e) {
                return JSON.parse(JSON.stringify(this.DEFAULT_SETTINGS));
            }
        },

        /**
         * Load custom user presets
         */
        loadCustomPresets: function () {
            try {
                var storage = this._getStorage();
                var raw = storage ? storage.getItem(this.CUSTOM_PRESETS_KEY) : null;
                if (raw) return JSON.parse(raw);
            } catch (e) {}
            return {};
        },

        /**
         * Save a custom preset
         */
        saveCustomPreset: function (name, styleObj) {
            try {
                var custom = this.loadCustomPresets();
                custom[name] = Object.assign({}, styleObj, { name: name });
                var storage = this._getStorage();
                if (storage) {
                    storage.setItem(this.CUSTOM_PRESETS_KEY, JSON.stringify(custom));
                }
                return true;
            } catch (e) {
                return false;
            }
        },

        /**
         * Apply a preset by name
         */
        getPresetStyle: function (presetName) {
            if (this.PRESETS[presetName]) {
                return Object.assign({}, this.DEFAULT_STYLE, this.PRESETS[presetName]);
            }
            var custom = this.loadCustomPresets();
            if (custom[presetName]) {
                return Object.assign({}, this.DEFAULT_STYLE, custom[presetName]);
            }
            return Object.assign({}, this.DEFAULT_STYLE);
        }
    };

    window.SE_PresetsManager = PresetsManager;

})(window);
