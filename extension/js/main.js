/**
 * SE Caption Generator - Main Application Controller
 */

(function () {
    'use strict';

    var csInterface = null;
    if (typeof CSInterface !== 'undefined') {
        try {
            csInterface = new CSInterface();
        } catch (e) {
            console.warn("CSInterface initialization error:", e);
        }
    }



    // App state
    var state = {
        activeTab: "generate",
        sourceMode: "comp", // "comp", "footage", "import"
        selectedFilePath: "",
        compInfo: null,
        isProcessing: false,
        currentStage: "",
        progressPercent: 0,
        lastGeneratedCaptions: null,
        lastNormalizedTranscript: null,
        settings: null,
        detectedLanguage: null,
        fontCatalog: [],
        currentFontFamily: "",
        currentFontStyle: "Regular",
        pendingRebuild: false,
        pendingAudioJob: null,
        selectedAudioLayer: null,
        footageInfo: null,
        importedFilePath: "",
        lastTranscriptMediaPath: ""
    };

    // DOM Elements Cache
    var dom = {};

    // Match the panel to After Effects' own brightness setting
    function applyHostTheme() {
        if (!csInterface || !csInterface.getHostEnvironment) return;
        try {
            var skin = csInterface.getHostEnvironment().appSkinInfo;
            var c = skin && skin.panelBackgroundColor && skin.panelBackgroundColor.color;
            if (!c) return;
            var r = Math.round(c.red), g = Math.round(c.green), b = Math.round(c.blue);
            var lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
            var shade = function (amt) {
                var f = function (v) { return Math.max(0, Math.min(255, Math.round(v + amt * 255))); };
                return "rgb(" + f(r) + "," + f(g) + "," + f(b) + ")";
            };
            var root = document.documentElement.style;
            var light = lum > 0.55;
            document.body.classList.toggle('theme-light', light);
            root.setProperty('--bg-main', shade(0));
            root.setProperty('--bg-card', shade(light ? -0.035 : 0.035));
            root.setProperty('--bg-secondary', shade(light ? -0.07 : 0.07));
            root.setProperty('--bg-input', shade(light ? 0.05 : -0.035));
        } catch (e) {}
    }

    function init() {
        try {
            applyHostTheme();
            if (csInterface && csInterface.addEventListener) {
                try { csInterface.addEventListener("com.adobe.csxs.events.ThemeColorChanged", applyHostTheme); } catch (eTheme) {}
            }
            cacheDom();
            bindEvents();

            // Load settings
            try {
                if (window.SE_PresetsManager) {
                    state.settings = window.SE_PresetsManager.loadSettings();
                    syncSettingsToUi();
                    initCollapsibleCards();
                    updateLayoutPreview();
                    updateCardSummaries();
                }
            } catch (eSettings) {
                console.warn("[SE-Init] Settings load error:", eSettings);
            }

            // Check environment & license
            try {
                checkSystemStatus();
            } catch (eSys) {
                console.warn("[SE-Init] System check error:", eSys);
            }

            try {
                updateLicenseUi();
                // Silent background re-check (at most once a day, never counts a new use)
                window.SE_LicenseManager.revalidate().then(function (r) {
                    if (r.checked) updateLicenseUi();
                    if (r.removed) showToast("Your license is no longer active: " + (r.message || ""), "error");
                });
            } catch (eLic) {
                console.warn("[SE-Init] License UI error:", eLic);
            }

            // Refresh AE comp information & available fonts
            try {
                refreshSourceInfo();
            } catch (eComp) {
                console.warn("[SE-Init] Source info error:", eComp);
            }

            try {
                fetchAeFonts();
            } catch (eFonts) {
                console.warn("[SE-Init] Font fetch error:", eFonts);
            }

            // Re-read the comp / selection whenever the user comes back to the panel
            var focusTimer = null;
            window.addEventListener('focus', function () {
                if (focusTimer) clearTimeout(focusTimer);
                focusTimer = setTimeout(function () {
                    if (state.isProcessing) return;
                    if (state.activeTab === "generate") refreshSourceInfo();
                    else if (state.activeTab === "animate") refreshAnimTargetInfo();
                }, 150);
            });

            if (window.SE_Diagnostics) {
                window.SE_Diagnostics.log("INFO", "SE Caption Generator initialized successfully.");
            }
        } catch (eCritical) {
            console.error("[SE-Init] Critical init error:", eCritical);
            if (window.SE_Diagnostics) {
                window.SE_Diagnostics.log("ERROR", "Critical init error: " + eCritical.message, eCritical.stack);
            }
        }
    }

    function cacheDom() {
        // Navigation
        dom.navTabs = document.querySelectorAll('.nav-item');
        dom.tabPanes = document.querySelectorAll('.tab-pane');

        // Source & Info
        dom.sourceSelector = document.getElementById('source-mode-select');
        dom.compInfoBox = document.getElementById('comp-info-box');
        dom.compTitle = document.getElementById('comp-title');
        dom.compDuration = document.getElementById('comp-duration');
        dom.compResolution = document.getElementById('comp-resolution');
        dom.compFps = document.getElementById('comp-fps');
        dom.compAudio = document.getElementById('comp-audio');
        dom.refreshCompBtn = document.getElementById('refresh-comp-btn');
        dom.fileImportInput = document.getElementById('file-import-input');
        dom.importFileBtn = document.getElementById('import-file-btn');
        dom.importedFileName = document.getElementById('imported-file-name');

        // Caption Configuration in Generate tab
        dom.genActiveStyleBadge = document.getElementById('gen-active-style-badge');
        dom.genActiveStyleSubtext = document.getElementById('gen-active-style-subtext');
        dom.genLangSelect = document.getElementById('gen-language-select');
        dom.genPosBtns = document.querySelectorAll('.gen-pos-btn');
        dom.genLayerSpacingToggle = document.getElementById('gen-layer-spacing-toggle');
        dom.genLayerSpacingStatus = document.getElementById('gen-layer-spacing-status');
        dom.genLayerSpacingContainer = document.getElementById('gen-layer-spacing-container');
        dom.genLayerSpacingNum = document.getElementById('gen-layer-spacing-num');
        dom.genLayerSpacingSlider = document.getElementById('gen-layer-spacing-slider');
        dom.languageResultDisplay = document.getElementById('language-result-display');
        dom.languageResultText = document.getElementById('language-result-text');

        // Generation
        dom.generateBtn = document.getElementById('generate-captions-btn');
        dom.rebuildBtn = document.getElementById('rebuild-captions-btn');
        dom.reviewToggle = document.getElementById('gen-review-toggle');
        dom.progressCard = document.getElementById('progress-card');
        dom.progressStage = document.getElementById('progress-stage-text');
        dom.progressBar = document.getElementById('progress-bar-fill');
        dom.progressPercent = document.getElementById('progress-percent-text');
        dom.progressDetail = document.getElementById('progress-detail-text');
        dom.cancelBtn = document.getElementById('cancel-job-btn');
        dom.detectedLangBadge = document.getElementById('detected-lang-badge');
        dom.exportDropdown = document.getElementById('export-dropdown');
        dom.exportBtn = document.getElementById('export-transcript-btn');

        // Modals
        dom.upgradeModal = document.getElementById('upgrade-modal');
        dom.upgradeReason = document.getElementById('upgrade-modal-reason');
        dom.upgradeGetProBtn = document.getElementById('upgrade-get-pro-btn');
        dom.upgradeEnterLicBtn = document.getElementById('upgrade-enter-lic-btn');
        dom.closeUpgradeModal = document.getElementById('close-upgrade-modal');

        dom.duplicateModal = document.getElementById('duplicate-modal');
        dom.dupReplaceBtn = document.getElementById('dup-replace-btn');
        dom.dupAddBtn = document.getElementById('dup-add-btn');
        dom.dupCancelBtn = document.getElementById('dup-cancel-btn');

        // Style Mode & Sections
        dom.styleSourceBadge = document.getElementById('style-source-badge');
        dom.styleSourceBtns = document.querySelectorAll('.style-source-btn');
        dom.styleModeDesc = document.getElementById('style-mode-description');
        dom.styleSectionAeDefault = document.getElementById('style-section-ae-default');
        dom.styleSectionCustom = document.getElementById('style-section-custom');

        // Searchable Font Controls
        dom.refreshFontsBtn = document.getElementById('refresh-fonts-btn');
        dom.fontFamilySearch = document.getElementById('font-family-search');
        dom.fontFamilyDropdown = document.getElementById('font-family-dropdown');
        dom.fontStyleSelect = document.getElementById('font-style-select');
        dom.fontPostscriptBadge = document.getElementById('font-postscript-badge');

        // Style controls
        dom.presetChips = document.querySelectorAll('.preset-chip');
        dom.fontInput = document.getElementById('style-font');
        dom.fontSizeInput = document.getElementById('style-font-size');
        dom.fontSizeVal = document.getElementById('style-font-size-val');
        dom.fillColorInput = document.getElementById('style-fill-color');
        dom.fillColorHex = document.getElementById('style-fill-color-hex');
        dom.strokeToggle = document.getElementById('style-stroke-toggle');
        dom.strokeWidthInput = document.getElementById('style-stroke-width');
        dom.strokeWidthVal = document.getElementById('style-stroke-width-val');
        dom.strokeColorInput = document.getElementById('style-stroke-color');
        dom.strokeColorHex = document.getElementById('style-stroke-color-hex');
        dom.trackingInput = document.getElementById('style-tracking');
        dom.trackingVal = document.getElementById('style-tracking-val');
        dom.alignBtns = document.querySelectorAll('.align-btn');
        dom.posBtns = document.querySelectorAll('.pos-btn');
        dom.safeMarginSelect = document.getElementById('style-safe-margin');
        dom.bgBoxToggle = document.getElementById('style-bgbox-toggle');
        dom.bgColorInput = document.getElementById('style-bg-color');
        dom.bgOpacityInput = document.getElementById('style-bg-opacity');
        dom.bgOpacityVal = document.getElementById('style-bg-opacity-val');
        dom.styleBgboxControls = document.getElementById('style-bgbox-controls');
        // Animate tab
        dom.animTab = document.getElementById('tab-animate');
        dom.animTargetBtns = document.querySelectorAll('.anim-target-btn');
        dom.animTargetInfo = document.getElementById('anim-target-info');
        dom.animRefreshBtn = document.getElementById('anim-refresh-btn');
        dom.animPresetGrid = document.getElementById('anim-preset-grid');
        dom.animSyncColorGroup = document.getElementById('anim-sync-color-group');
        dom.animSyncPopGroup = document.getElementById('anim-sync-pop-group');
        dom.animRevealGroup = document.getElementById('anim-reveal-group');
        dom.animEmphControls = document.getElementById('anim-emph-controls');
        dom.animApplyBtn = document.getElementById('anim-apply-btn');
        dom.animRemoveBtn = document.getElementById('anim-remove-btn');
        dom.animPreviewStage = document.getElementById('anim-preview-stage');
        dom.animPreviewText = document.getElementById('anim-preview-text');
        dom.animPreviewProgress = document.getElementById('anim-preview-progress');
        dom.animPreviewSource = document.getElementById('anim-preview-source');
        dom.animPreviewPlay = document.getElementById('anim-preview-play');
        dom.animPreviewUseLayer = document.getElementById('anim-preview-use-layer');
        dom.genLayoutSection = document.getElementById('gen-layout-section');
        dom.audioLayerSelect = document.getElementById('audio-layer-select');
        dom.audioLayerGroup = document.getElementById('audio-layer-group');
        dom.workAreaToggle = document.getElementById('work-area-toggle');
        dom.qualitySelect = document.getElementById('gen-quality-select');
        dom.modelSelect = document.getElementById('gen-model-select');
        dom.modelHint = document.getElementById('gen-model-hint');
        dom.vocabularyInput = document.getElementById('gen-vocabulary');
        dom.preciseToggle = document.getElementById('gen-precise-toggle');
        dom.suppressToggle = document.getElementById('gen-suppress-toggle');
        dom.voiceBoostToggle = document.getElementById('gen-voiceboost-toggle');
        dom.vadToggle = document.getElementById('gen-vad-toggle');
        dom.vadHint = document.getElementById('gen-vad-hint');
        dom.translateToggle = document.getElementById('gen-translate-toggle');
        dom.importSrtBtn = document.getElementById('import-srt-btn');
        dom.layoutPreviewText = document.getElementById('layout-preview-text');
        dom.layoutPreviewMeta = document.getElementById('layout-preview-meta');
        dom.syncOffsetInput = document.getElementById('timing-sync-offset');
        dom.layerNamingSelect = document.getElementById('adv-layer-naming');
        dom.styleQuickGrid = document.getElementById('style-quick-grid');
        dom.scaleCompToggle = document.getElementById('style-scale-comp');
        dom.shadowToggle = document.getElementById('style-shadow-toggle');
        dom.shadowControls = document.getElementById('style-shadow-controls');
        dom.shadowColor = document.getElementById('style-shadow-color');
        dom.shadowOpacity = document.getElementById('style-shadow-opacity');
        dom.shadowDistance = document.getElementById('style-shadow-distance');
        dom.shadowSoftness = document.getElementById('style-shadow-softness');
        dom.styleLayerSpacingToggle = document.getElementById('style-layer-spacing-toggle');
        dom.styleLayerSpacingStatus = document.getElementById('style-layer-spacing-status');
        dom.styleLayerSpacingContainer = document.getElementById('style-layer-spacing-container');
        dom.styleLayerSpacingSlider = document.getElementById('style-layer-spacing');
        dom.styleLayerSpacingVal = document.getElementById('style-layer-spacing-val');
        dom.savePresetBtn = document.getElementById('save-custom-preset-btn');

        // Timing controls
        dom.maxCharsInput = document.getElementById('timing-max-chars');
        dom.maxWordsInput = document.getElementById('timing-max-words');
        dom.minFramesInput = document.getElementById('timing-min-frames');
        dom.maxFramesInput = document.getElementById('timing-max-frames');
        dom.fpsSelect = document.getElementById('timing-fps-select');
        dom.consistentToggle = document.getElementById('timing-consistent-toggle');
        dom.maxCharsLineInput = document.getElementById('timing-max-chars-line');
        dom.lineBreakSelect = document.getElementById('timing-line-break');
        dom.closeGapInput = document.getElementById('timing-close-gap');
        dom.minGapInput = document.getElementById('timing-min-gap');
        dom.presetGrid = document.getElementById('timing-preset-grid');
        dom.timingTab = document.getElementById('tab-timing');
        dom.advancedTab = document.getElementById('tab-advanced');

        // Advanced controls
        dom.removeFillersToggle = document.getElementById('adv-remove-fillers');
        dom.normPunctToggle = document.getElementById('adv-norm-punct');
        dom.capSentencesToggle = document.getElementById('adv-cap-sentences');
        dom.removeRepeatsToggle = document.getElementById('adv-remove-repeats');
        dom.preserveWordingToggle = document.getElementById('adv-preserve-wording');
        dom.maxLinesSelect = document.getElementById('adv-max-lines');
        dom.maxWordsLineInput = document.getElementById('adv-max-words-line');
        dom.minPauseInput = document.getElementById('adv-min-pause');
        dom.textCaseSelect = document.getElementById('adv-text-case');
        dom.punctuationSelect = document.getElementById('adv-punctuation');
        dom.fillerWordsInput = document.getElementById('adv-filler-words');
        dom.fillerContainer = document.getElementById('adv-filler-container');
        dom.censorToggle = document.getElementById('adv-censor-toggle');
        dom.censorControls = document.getElementById('adv-censor-controls');
        dom.censorWordsInput = document.getElementById('adv-censor-words');
        dom.censorStyleSelect = document.getElementById('adv-censor-style');
        dom.createFolderToggle = document.getElementById('adv-create-folder');
        dom.clearTempBtn = document.getElementById('adv-clear-temp-btn');
        dom.resetSettingsBtn = document.getElementById('adv-reset-settings-btn');

        // Diagnostics
        dom.diagWhisper = document.getElementById('diag-whisper-status');
        dom.diagFfmpeg = document.getElementById('diag-ffmpeg-status');
        dom.diagModel = document.getElementById('diag-model-status');
        dom.diagAe = document.getElementById('diag-ae-status');
        dom.diagTestWhisper = document.getElementById('diag-test-whisper');
        dom.diagTestFfmpeg = document.getElementById('diag-test-ffmpeg');
        dom.diagTestAe = document.getElementById('diag-test-ae');
        dom.diagOpenLogs = document.getElementById('diag-open-logs');

        // License
        dom.licStatusDot = document.getElementById('lic-status-dot');
        dom.licStatusText = document.getElementById('lic-status-text');
        dom.licTypeText = document.getElementById('lic-type-text');
        dom.licKeyInput = document.getElementById('lic-key-input');
        dom.licActivateBtn = document.getElementById('lic-activate-btn');
        dom.licDeactivateBtn = document.getElementById('lic-deactivate-btn');
        dom.licUsageText = document.getElementById('lic-usage-text');
        dom.licErrorBox = document.getElementById('lic-error-box');
        dom.licErrorMsg = document.getElementById('lic-error-msg');
        dom.licTechToggle = document.getElementById('lic-tech-toggle');
        dom.licTechDetails = document.getElementById('lic-tech-details');

        // Toast notifications
        dom.toastContainer = document.getElementById('toast-container');
    }

    function bindEvents() {
        // Tab switching
        dom.navTabs.forEach(function (tab) {
            tab.addEventListener('click', function () {
                var target = this.getAttribute('data-tab');
                switchTab(target);
            });
        });

        // Source selection
        dom.sourceSelector.addEventListener('change', function () {
            state.sourceMode = this.value;
            if (state.sourceMode === "import") {
                if (!state.importedFilePath) pickMediaFile();
                else refreshSourceInfo();
            } else {
                refreshSourceInfo();
            }
        });

        dom.importFileBtn.addEventListener('click', function () {
            pickMediaFile();
        });

        dom.fileImportInput.addEventListener('change', function (e) {
            if (this.files && this.files.length > 0) {
                var file = this.files[0];
                state.selectedFilePath = file.path || file.name;
                state.importedFilePath = state.selectedFilePath;
                dom.importedFileName.textContent = file.name;
                state.sourceMode = "import";
                dom.sourceSelector.value = "import";
                showToast("Imported media: " + file.name, "info");
            }
        });

        dom.refreshCompBtn.addEventListener('click', function () {
            refreshSourceInfo();
        });

        // Generate button
        dom.generateBtn.addEventListener('click', function () {
            startCaptionGeneration();
        });

        // Review step toggle
        if (dom.reviewToggle) {
            dom.reviewToggle.addEventListener('change', function () {
                state.settings.reviewBeforeCreate = this.checked;
                saveCurrentSettings();
            });
        }

        // Rebuild from the last transcript (no speech recognition)
        if (dom.rebuildBtn) {
            dom.rebuildBtn.addEventListener('click', function () {
                startCaptionRebuild();
            });
        }

        // Cancel job
        dom.cancelBtn.addEventListener('click', function () {
            cancelGeneration();
        });

        // Duplicate modal choices
        dom.dupReplaceBtn.addEventListener('click', function () {
            closeDuplicateModal();
            runPendingJob({ replaceExisting: true });
        });
        dom.dupAddBtn.addEventListener('click', function () {
            closeDuplicateModal();
            runPendingJob({ replaceExisting: false });
        });
        dom.dupCancelBtn.addEventListener('click', function () {
            closeDuplicateModal();
            state.pendingRebuild = false;
            resetProgressUi();
        });

        // Upgrade modal
        dom.upgradeGetProBtn.addEventListener('click', function () {
            openExternalUrl(window.SE_LicenseManager.CONFIG.GUMROAD_PURCHASE_URL || "https://gumroad.com");
        });
        dom.upgradeEnterLicBtn.addEventListener('click', function () {
            closeUpgradeModal();
            switchTab('license');
        });
        dom.closeUpgradeModal.addEventListener('click', function () {
            closeUpgradeModal();
        });

        // Preset chips
        dom.presetChips.forEach(function (chip) {
            chip.addEventListener('click', function () {
                var presetKey = this.getAttribute('data-preset');
                applyPreset(presetKey);
            });
        });

        // Style Mode Selector buttons
        if (dom.styleSourceBtns) {
            dom.styleSourceBtns.forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var src = this.getAttribute('data-source');
                    setStyleSource(src);
                });
            });
        }

        // Active style badge click in Generate tab
        if (dom.genActiveStyleBadge) {
            dom.genActiveStyleBadge.addEventListener('click', function () {
                switchTab('style');
            });
        }

        // Refresh AE fonts button
        if (dom.refreshFontsBtn) {
            dom.refreshFontsBtn.addEventListener('click', function () {
                refreshAeFontsUserTriggered();
            });
        }

        // Searchable font picker events
        if (dom.fontFamilySearch) {
            dom.fontFamilySearch.addEventListener('input', function () {
                filterFontFamilies(this.value);
            });
            dom.fontFamilySearch.addEventListener('focus', function () {
                filterFontFamilies(this.value);
            });
        }
        document.addEventListener('click', function (e) {
            if (dom.fontFamilyDropdown && dom.fontFamilySearch) {
                if (!dom.fontFamilyDropdown.contains(e.target) && e.target !== dom.fontFamilySearch) {
                    dom.fontFamilyDropdown.style.display = "none";
                }
            }
        });
        if (dom.fontStyleSelect) {
            dom.fontStyleSelect.addEventListener('change', function () {
                resolveSelectedFontPostscript();
            });
        }

        // Generate tab controls listeners (Language, Position, Layer Spacing)
        bindGenerateInputs();

        // Style controls listeners
        bindStyleInputs();

        // Timing controls listeners
        bindTimingInputs();
        bindAnimateInputs();
        bindEmojiTab();

        // Advanced controls listeners
        bindAdvancedInputs();

        // License buttons
        dom.licActivateBtn.addEventListener('click', function () {
            handleActivateLicense();
        });
        dom.licDeactivateBtn.addEventListener('click', function () {
            handleDeactivateLicense();
        });

        if (dom.licTechToggle) {
            dom.licTechToggle.addEventListener('click', function () {
                if (dom.licTechDetails) {
                    var isHidden = dom.licTechDetails.style.display === "none";
                    dom.licTechDetails.style.display = isHidden ? "block" : "none";
                    dom.licTechToggle.textContent = isHidden ? "Hide technical details" : "Show technical details";
                }
            });
        }

        // Diagnostics tests
        dom.diagTestWhisper.addEventListener('click', function () {
            runWhisperTest();
        });
        dom.diagTestFfmpeg.addEventListener('click', function () {
            runFfmpegTest();
        });
        dom.diagTestAe.addEventListener('click', function () {
            runAeTest();
        });
        dom.diagOpenLogs.addEventListener('click', function () {
            showLogsModal();
        });

        // Export transcript
        dom.exportBtn.addEventListener('click', function () {
            var format = dom.exportDropdown.value;
            handleExportTranscript(format);
        });
    }

    function switchTab(tabId) {
        state.activeTab = tabId;
        dom.navTabs.forEach(function (t) {
            t.classList.toggle('active', t.getAttribute('data-tab') === tabId);
        });
        dom.tabPanes.forEach(function (p) {
            p.classList.toggle('active', p.id === 'tab-' + tabId);
        });
        if (tabId === "about") {
            checkSystemStatus();
        } else if (tabId === "license") {
            updateLicenseUi();
        } else if (tabId === "animate") {
            refreshAnimTargetInfo();
            loadPreviewFromSelection(false);
        } else if (tabId === "emoji") {
            refreshEmojiTab();
        }
    }

    function fillAboutInfo() {
        var set = function (id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; };
        try {
            var p = window.SE_Bridge.getPaths(true);
            var fs = require('fs'), path = require('path');
            var mb = 0;
            try { mb = Math.round(fs.statSync(p.modelPath).size / 1048576); } catch (e) {}
            set('about-model', path.basename(p.modelPath) + (mb ? " (" + mb + " MB)" : " (missing)"));
            var where = /engine[\\\/]mac/.test(p.whisperPath) ? "bundled" : (/homebrew|usr[\\\/]local/.test(p.whisperPath) ? "Homebrew" : "bundled");
            var gpu = (p.platform === "darwin") ? (p.arch === "arm64" ? "Metal GPU" : "Intel CPU/GPU") : "CPU";
            set('about-engine', "whisper.cpp · " + gpu + " · " + where);
            var plat = { darwin: "macOS", win32: "Windows", linux: "Linux" }[p.platform] || p.platform;
            set('about-platform', plat + " " + (p.arch === "arm64" ? "Apple Silicon" : p.arch) + " · " + require('os').cpus().length + " cores");
        } catch (e) {
            set('about-model', "-"); set('about-engine', "-"); set('about-platform', "Open inside After Effects");
        }
    }

    function checkSystemStatus() {
        fillAboutInfo();
        if (!window.SE_Diagnostics) return;

        // 1. Whisper Executable Check (Independent)
        if (dom.diagWhisper) {
            dom.diagWhisper.textContent = "Checking...";
            dom.diagWhisper.style.color = "var(--accent)";
            window.SE_Diagnostics.checkWhisper(6000).then(function (res) {
                if (!dom.diagWhisper) return;
                if (res.status === "Available") {
                    dom.diagWhisper.textContent = "Available (" + (res.version || "Ready") + ")";
                    dom.diagWhisper.style.color = "#34C759";
                } else if (res.status === "Not Found") {
                    dom.diagWhisper.textContent = "Not Found";
                    dom.diagWhisper.style.color = "#FF3B30";
                } else if (res.status === "Timed Out") {
                    dom.diagWhisper.textContent = "Timed Out";
                    dom.diagWhisper.style.color = "#FF9500";
                } else if (res.status === "Invalid") {
                    dom.diagWhisper.textContent = "Invalid";
                    dom.diagWhisper.style.color = "#FF9500";
                } else {
                    dom.diagWhisper.textContent = "Error";
                    dom.diagWhisper.style.color = "#FF3B30";
                }
            }).catch(function () {
                if (dom.diagWhisper) {
                    dom.diagWhisper.textContent = "Error";
                    dom.diagWhisper.style.color = "#FF3B30";
                }
            });
        }

        // 2. FFmpeg Executable Check (Independent)
        if (dom.diagFfmpeg) {
            dom.diagFfmpeg.textContent = "Checking...";
            dom.diagFfmpeg.style.color = "var(--accent)";
            window.SE_Diagnostics.checkFFmpeg(6000).then(function (res) {
                if (!dom.diagFfmpeg) return;
                if (res.status === "Available") {
                    dom.diagFfmpeg.textContent = "Available (" + (res.version || "Ready") + ")";
                    dom.diagFfmpeg.style.color = "#34C759";
                } else if (res.status === "Not Found") {
                    dom.diagFfmpeg.textContent = "Not Found";
                    dom.diagFfmpeg.style.color = "#FF3B30";
                } else if (res.status === "Timed Out") {
                    dom.diagFfmpeg.textContent = "Timed Out";
                    dom.diagFfmpeg.style.color = "#FF9500";
                } else if (res.status === "Invalid") {
                    dom.diagFfmpeg.textContent = "Invalid";
                    dom.diagFfmpeg.style.color = "#FF9500";
                } else {
                    dom.diagFfmpeg.textContent = "Error";
                    dom.diagFfmpeg.style.color = "#FF3B30";
                }
            }).catch(function () {
                if (dom.diagFfmpeg) {
                    dom.diagFfmpeg.textContent = "Error";
                    dom.diagFfmpeg.style.color = "#FF3B30";
                }
            });
        }

        // 3. Local Model File Check (Independent)
        if (dom.diagModel) {
            dom.diagModel.textContent = "Checking...";
            dom.diagModel.style.color = "var(--accent)";
            window.SE_Diagnostics.checkModel(5000).then(function (res) {
                if (!dom.diagModel) return;
                if (res.status === "Available") {
                    dom.diagModel.textContent = "Available (" + res.sizeMb + " MB)";
                    dom.diagModel.style.color = "#34C759";
                } else if (res.status === "Not Found") {
                    dom.diagModel.textContent = "Not Found";
                    dom.diagModel.style.color = "#FF3B30";
                } else if (res.status === "Invalid Size") {
                    dom.diagModel.textContent = "Invalid Size (" + res.sizeMb + " MB)";
                    dom.diagModel.style.color = "#FF9500";
                } else {
                    dom.diagModel.textContent = "Unreadable";
                    dom.diagModel.style.color = "#FF3B30";
                }
            }).catch(function () {
                if (dom.diagModel) {
                    dom.diagModel.textContent = "Unreadable";
                    dom.diagModel.style.color = "#FF3B30";
                }
            });
        }

        // 4. AE Host Connection Check (Independent)
        if (dom.diagAe) {
            dom.diagAe.textContent = "Checking...";
            dom.diagAe.style.color = "var(--accent)";
            window.SE_Diagnostics.checkAEConnection(6000).then(function (res) {
                if (!dom.diagAe) return;
                if (res.status === "Connected") {
                    dom.diagAe.textContent = "Connected (AE " + (res.version || "") + ")";
                    dom.diagAe.style.color = "#34C759";
                } else if (res.status === "Host Not Responding") {
                    dom.diagAe.textContent = "Host Not Responding";
                    dom.diagAe.style.color = "#FF9500";
                } else if (res.status === "Timed Out") {
                    dom.diagAe.textContent = "Timed Out";
                    dom.diagAe.style.color = "#FF9500";
                } else {
                    dom.diagAe.textContent = "Script Error";
                    dom.diagAe.style.color = "#FF3B30";
                }
            }).catch(function () {
                if (dom.diagAe) {
                    dom.diagAe.textContent = "Script Error";
                    dom.diagAe.style.color = "#FF3B30";
                }
            });
        }
    }

    function updateLicenseUi() {
        var lic = window.SE_LicenseManager.getStatus();
        
        dom.licStatusDot.className = "status-dot " + (lic.isLicensed ? "status-online" : "status-offline");
        dom.licStatusText.textContent = lic.statusText;
        dom.licTypeText.textContent = lic.plan || (lic.isPro ? "PRO" : "None");
        dom.licUsageText.textContent = lic.usageText || (lic.isPro ? "Unlimited" : "0 / 3 generations used today");

        if (lic.isLicensed) {
            dom.licKeyInput.value = lic.licenseKey ? ("••••••••••••" + lic.licenseKey.slice(-4)) : "";
            dom.licKeyInput.disabled = true;
            dom.licActivateBtn.style.display = "none";
            dom.licDeactivateBtn.style.display = "inline-flex";
            if (dom.licErrorBox) dom.licErrorBox.style.display = "none";
        } else if (lic.isGraceExpired && lic.licenseKey) {
            // Key is stored - just needs an online re-check
            dom.licKeyInput.value = "••••••••••••" + lic.licenseKey.slice(-4);
            dom.licKeyInput.disabled = true;
            dom.licActivateBtn.style.display = "inline-flex";
            dom.licActivateBtn.disabled = false;
            dom.licActivateBtn.textContent = "Re-verify License";
            dom.licDeactivateBtn.style.display = "inline-flex";
        } else {
            dom.licKeyInput.disabled = false;
            dom.licActivateBtn.style.display = "inline-flex";
            dom.licActivateBtn.disabled = false;
            dom.licActivateBtn.textContent = "Activate License";
            dom.licDeactivateBtn.style.display = "none";
        }
    }

    function handleActivateLicense() {
        var key = (dom.licKeyInput && dom.licKeyInput.value) ? dom.licKeyInput.value.trim() : "";
        var lic = window.SE_LicenseManager.getStatus();
        var isReverify = !!(lic.isGraceExpired && lic.licenseKey && key.indexOf("•") !== -1);
        if (isReverify) key = lic.licenseKey;
        if (!key) {
            showToast("Please enter your Gumroad license key.", "error");
            if (dom.licErrorBox && dom.licErrorMsg) {
                dom.licErrorMsg.textContent = "Please enter your Gumroad license key.";
                dom.licErrorBox.style.display = "block";
            }
            return;
        }

        if (dom.licActivateBtn) {
            dom.licActivateBtn.disabled = true;
            dom.licActivateBtn.textContent = "Activating...";
        }
        if (dom.licErrorBox) dom.licErrorBox.style.display = "none";

        window.SE_LicenseManager.activate(key, { increment: !isReverify })
            .then(function (res) {
                if (dom.licActivateBtn) {
                    dom.licActivateBtn.disabled = false;
                    dom.licActivateBtn.textContent = "Activate License";
                }
                updateLicenseUi();
                showToast(res.userMessage || "License activated successfully!", "success");
            })
            .catch(function (err) {
                if (dom.licActivateBtn) {
                    dom.licActivateBtn.disabled = false;
                    dom.licActivateBtn.textContent = "Activate License";
                }
                updateLicenseUi();

                var friendlyMsg = (err && err.userMessage) ? err.userMessage : "Invalid license key.";
                var techDetails = (err && err.technicalDetails) ? err.technicalDetails : (err && err.message ? err.message : "No technical details available.");

                if (dom.licErrorBox && dom.licErrorMsg) {
                    dom.licErrorMsg.textContent = friendlyMsg;
                    if (dom.licTechDetails) {
                        dom.licTechDetails.textContent = techDetails;
                        dom.licTechDetails.style.display = "none";
                    }
                    if (dom.licTechToggle) {
                        dom.licTechToggle.textContent = "Show technical details";
                    }
                    dom.licErrorBox.style.display = "block";
                }

                showToast(friendlyMsg, "error");
            });
    }

    function handleDeactivateLicense() {
        if (confirm("Are you sure you want to deactivate your license on this machine?")) {
            window.SE_LicenseManager.deactivate();
            updateLicenseUi();
            dom.licKeyInput.value = "";
            showToast("License deactivated on this machine.", "info");
        }
    }

    /**
     * Refresh what will be transcribed. Always reads the ACTIVE comp (captions are
     * placed there, its fps/duration drive timing), plus footage info in footage mode.
     * callback(ok) is optional.
     */
    function refreshSourceInfo(callback) {
        var done = function (ok) { if (typeof callback === 'function') callback(ok); };
        if (!csInterface) {
            dom.compTitle.textContent = "Standalone Test Mode";
            dom.compDuration.textContent = "00:01:00";
            dom.compResolution.textContent = "1920 x 1080";
            dom.compFps.textContent = "30 fps";
            dom.compAudio.textContent = "Simulated Audio";
            done(false);
            return;
        }

        csInterface.evalScript("SE_getActiveCompInfo()", function (res) {
            var data = null;
            try { data = JSON.parse(res); } catch (e) { data = null; }

            if (data && data.success) {
                var compChanged = !state.compInfo || state.compInfo.id !== data.id;
                state.compInfo = data;
                if (compChanged) {
                    state.selectedAudioLayer = null;
                    // Each comp remembers its own last transcript (for Rebuild)
                    var remembered = loadTranscriptForComp(data);
                    if (remembered || state.lastNormalizedTranscript) {
                        state.lastNormalizedTranscript = remembered;
                        if (dom.rebuildBtn) dom.rebuildBtn.style.display = remembered ? "inline-flex" : "none";
                        scheduleLayoutPreview();
                    }
                }
            } else {
                state.compInfo = null;
            }
            renderAudioSourceOptions();

            if (state.sourceMode === "footage") {
                csInterface.evalScript("SE_getSelectedFootageInfo()", function (fres) {
                    var f = null;
                    try { f = JSON.parse(fres); } catch (e2) { f = null; }
                    state.footageInfo = (f && f.success && f.filePath) ? f : null;
                    renderSourceSummary();
                    done(!!state.compInfo);
                });
            } else {
                renderSourceSummary();
                done(!!state.compInfo);
            }
        });
    }

    function renderSourceSummary() {
        var ci = state.compInfo;
        var mode = state.sourceMode;
        var show = function (title, dur, res, fps, audio) {
            dom.compTitle.textContent = title;
            dom.compDuration.textContent = dur;
            dom.compResolution.textContent = res;
            dom.compFps.textContent = fps;
            dom.compAudio.textContent = audio;
        };
        if (dom.audioLayerGroup) dom.audioLayerGroup.style.display = (mode === "comp" && ci && ci.audioSourcesCount > 0) ? "block" : "none";
        if (dom.importFileBtn) dom.importFileBtn.style.display = (mode === "import") ? "inline-flex" : "none";
        if (dom.importedFileName) dom.importedFileName.style.display = (mode === "import") ? "block" : "none";

        if (!ci) {
            show("No composition open", "--:--", "---- x ----", "-- fps", "Open the comp you want captions in, then click Refresh.");
            return;
        }
        var res = ci.width + " x " + ci.height;
        var fps = ci.frameRate.toFixed(2).replace(/\.00$/, "") + " fps";

        if (mode === "comp") {
            var audio;
            if (!ci.audioSourcesCount) audio = "No audio layer in this comp";
            else audio = ci.audioSourcesCount + " audio layer" + (ci.audioSourcesCount === 1 ? "" : "s") + " found";
            show(ci.name, formatDuration(ci.duration), res, fps, audio);
        } else if (mode === "footage") {
            var fi = state.footageInfo;
            if (fi) {
                show(fi.name, formatDuration(fi.duration), res, fps, (fi.hasAudio ? "Has audio" : "No audio track") + " · captions go into \"" + ci.name + "\"");
            } else {
                show(ci.name, formatDuration(ci.duration), res, fps, "Select a video/audio item in the Project panel, then Refresh.");
            }
        } else {
            var name = state.importedFilePath ? String(state.importedFilePath).split(/[\\/]/).pop() : "No file chosen";
            show(name, formatDuration(ci.duration), res, fps, "Captions go into \"" + ci.name + "\" from 0:00");
        }
    }

    function renderAudioSourceOptions() {
        if (!dom.audioLayerSelect) return;
        var ci = state.compInfo;
        var sel = dom.audioLayerSelect;
        sel.innerHTML = "";
        if (!ci || !ci.audioSources || !ci.audioSources.length) return;

        var preferred = state.selectedAudioLayer || ci.preferredAudioLayer;
        ci.audioSources.forEach(function (src) {
            var opt = document.createElement('option');
            opt.value = String(src.layerIndex);
            var tags = [];
            if (!src.audioEnabled) tags.push("muted");
            if (src.kind === "comp") tags.push("precomp");
            if (src.timeRemap) tags.push("time-remapped");
            if (src.stretch !== 100) tags.push(Math.round(src.stretch) + "% speed");
            opt.textContent = src.layerIndex + ". " + src.layerName + (tags.length ? "  (" + tags.join(", ") + ")" : "");
            if (src.layerIndex === preferred) opt.selected = true;
            sel.appendChild(opt);
        });
        var mix = document.createElement('option');
        mix.value = "mix";
        mix.textContent = "Whole comp audio mix (renders in AE)";
        if (preferred === "mix") mix.selected = true;
        sel.appendChild(mix);
    }

    /**
     * Work out exactly what to transcribe and how its times map onto the comp.
     * Returns { kind: "file" | "render", path, startSec, durationSec, scale, offset, label } or { error }
     */
    function buildAudioJob() {
        var ci = state.compInfo;
        if (!ci && csInterface) return { error: "Open the composition you want captions in first." };
        var useWorkArea = !!state.settings.workAreaOnly && ci;
        var waStart = useWorkArea ? ci.workAreaStart : 0;
        var waEnd = useWorkArea ? (ci.workAreaStart + ci.workAreaDuration) : (ci ? ci.duration : Infinity);

        if (state.sourceMode === "import") {
            if (!state.importedFilePath) return { error: "Choose a video or audio file first." };
            return { kind: "file", path: state.importedFilePath, startSec: 0, durationSec: 0, scale: 1, offset: 0, label: "file" };
        }
        if (state.sourceMode === "footage") {
            if (!state.footageInfo) return { error: "Select a video or audio item in the Project panel, then click Refresh." };
            if (state.footageInfo.hasAudio === false) return { error: "The selected footage has no audio track." };
            return { kind: "file", path: state.footageInfo.filePath, startSec: 0, durationSec: 0, scale: 1, offset: 0, label: "footage" };
        }

        // Active comp
        if (!ci.audioSources || !ci.audioSources.length) {
            return { error: "This comp has no layer with audio. Add your video/voice-over, or choose another source." };
        }
        var choice = dom.audioLayerSelect && dom.audioLayerSelect.value ? dom.audioLayerSelect.value : String(ci.preferredAudioLayer);
        if (choice === "mix") {
            return { kind: "render", startSec: waStart, durationSec: Math.max(0.1, waEnd - waStart), scale: 1, offset: waStart, label: "comp mix" };
        }
        var src = null;
        for (var i = 0; i < ci.audioSources.length; i++) {
            if (String(ci.audioSources[i].layerIndex) === choice) src = ci.audioSources[i];
        }
        if (!src) return { error: "Pick the audio layer to transcribe." };

        var rangeStart = Math.max(src.inPoint, waStart, 0);
        var rangeEnd = Math.min(src.outPoint, waEnd);
        if (rangeEnd - rangeStart < 0.05) {
            return { error: "\"" + src.layerName + "\" is outside the " + (useWorkArea ? "work area" : "comp") + "." };
        }

        // Precomps, time remapping and reversed layers: let AE render what you hear
        if (src.kind !== "file" || src.timeRemap || !(src.stretch > 0)) {
            return { kind: "render", startSec: rangeStart, durationSec: rangeEnd - rangeStart, scale: 1, offset: rangeStart, label: src.layerName, muted: !src.audioEnabled };
        }

        var k = src.stretch / 100;           // comp seconds per source second
        return {
            kind: "file",
            path: src.filePath,
            startSec: Math.max(0, (rangeStart - src.startTime) / k),
            durationSec: (rangeEnd - rangeStart) / k,
            scale: k,
            offset: rangeStart,
            label: src.layerName,
            muted: !src.audioEnabled
        };
    }

    function formatDuration(sec) {
        if (!sec || isNaN(sec)) return "00:00";
        var m = Math.floor(sec / 60);
        var s = Math.floor(sec % 60);
        return (m < 10 ? "0" + m : m) + ":" + (s < 10 ? "0" + s : s);
    }

    /**
     * Start Caption Generation Pipeline
     */
    function checkPlanAllowsGeneration() {
        var ci = state.compInfo;
        var videoDur = ci ? ci.duration : 60;
        if (ci && state.settings.workAreaOnly && ci.workAreaDuration > 0) videoDur = ci.workAreaDuration;
        var limitCheck = window.SE_LicenseManager.checkGenerationLimits({
            videoDurationSec: videoDur,
            captionChars: state.settings.maxChars,
            captionWords: state.settings.maxWords,
            captionFrames: state.settings.maxFrames
        });

        if (!limitCheck.allowed) {
            if (limitCheck.requiresLicense) {
                showToast(limitCheck.reason, "error");
                switchTab('license');
                return false;
            }
            if (limitCheck.isUpgradeRequired) {
                showUpgradeModal(limitCheck.reason);
                return false;
            }
        }
        return true;
    }

    function startCaptionGeneration() {
        if (state.isProcessing) return;
        state.pendingRebuild = false;

        // 1. Plan limits verification
        if (!checkPlanAllowsGeneration()) return;

        // 2. Always re-read the active comp: the user may have switched comps
        dom.generateBtn.disabled = true;
        refreshSourceInfo(function () {
            dom.generateBtn.disabled = false;
            var job = buildAudioJob();
            if (job.error) {
                showToast(job.error, "error");
                return;
            }
            if (job.muted) showToast("Note: \"" + job.label + "\" is muted in the comp - transcribing it anyway.", "info");
            state.pendingAudioJob = job;

            // 3. Check for existing captions in the comp
            if (csInterface && state.compInfo) {
                csInterface.evalScript("SE_detectExistingCaptions()", function (res) {
                    try {
                        var data = JSON.parse(res);
                        if (data.hasCaptions) {
                            showDuplicateModal();
                            return;
                        }
                    } catch (e) {}
                    proceedWithGeneration({ replaceExisting: false });
                });
            } else {
                proceedWithGeneration({ replaceExisting: false });
            }
        });
    }

    /**
     * Core Asynchronous Processing Pipeline
     */
    function proceedWithGeneration(options) {
        var job = state.pendingAudioJob || buildAudioJob();
        if (!job || job.error) {
            showToast((job && job.error) || "Nothing to transcribe.", "error");
            return;
        }
        state.isProcessing = true;
        setGenerationUiState(true);
        if (dom.languageResultDisplay) dom.languageResultDisplay.style.display = "none";
        if (dom.detectedLangBadge) dom.detectedLangBadge.style.display = "none";

        var tempInfo = null;
        state.lastTranscriptMediaPath = job.path || ("render:" + job.label);
        updateProgress("Preparing audio", 3, "Setting up a private work folder...");

        try {
            tempInfo = window.SE_Bridge.createJobTempDir();
        } catch (e) {
            failGeneration("Couldn't create a temporary folder: " + e.message);
            return;
        }

        var path = (typeof require !== 'undefined') ? require('path') : { join: function (a, b) { return a + "/" + b; } };
        var tempWavPath = path.join(tempInfo.jobDir, "audio.wav");
        var settings = state.settings;

        // Step 0 (precomps / comp mix): let After Effects render the audio first
        var getSourceFile = function () {
            if (job.kind !== "render") return Promise.resolve(job.path);
            updateProgress("Rendering audio", 6, "After Effects is rendering the comp audio (" + formatDuration(job.durationSec) + ")...");
            return new Promise(function (resolve, reject) {
                evalJsonScript("SE_renderCompAudio", {
                    outputBase: path.join(tempInfo.jobDir, "comp_audio"),
                    start: job.startSec,
                    duration: job.durationSec
                }, function (r) {
                    if (r && r.success) resolve(r.filePath);
                    else reject(new Error((r && r.error) || "After Effects could not render the comp audio."));
                });
            });
        };

        var extract = function (file, boost) {
            var extractOpts = job.kind === "render" ? { voiceBoost: boost } : { startSec: job.startSec, durationSec: job.durationSec, voiceBoost: boost };
            return window.SE_Bridge.extractAudio(file, tempWavPath, function (prog) {
                var pct = (typeof prog.percent === "number") ? prog.percent : 50;
                updateProgress("Extracting audio", 8 + Math.round(pct * 0.17), "Preparing speech audio... " + (prog.detail || ""));
            }, extractOpts).catch(function (err) {
                if (boost && !window.SE_Bridge.isCancelled) return extract(file, false); // filter not supported -> plain extraction
                throw err;
            });
        };

        var transcribeStart = 0;
        getSourceFile()
        .then(function (file) {
            updateProgress("Extracting audio", 8, "Preparing speech audio...");
            return extract(file, !!settings.voiceBoost);
        })
        .then(function (wavFile) {
            updateProgress("Loading Whisper", 27, "Loading the speech model...");
            var selectedLang = settings.transcriptionLanguage || settings.language || "auto";
            transcribeStart = Date.now();
            return window.SE_Bridge.transcribeAudio(wavFile, {
                language: selectedLang,
                quality: settings.transcriptionQuality || "best",
                precise: settings.preciseTiming !== false,
                suppressNonSpeech: settings.suppressNonSpeech !== false,
                vocabulary: settings.vocabulary || "",
                translate: !!settings.translateToEnglish,
                useVad: !!settings.useVad
            }, function (prog) {
                if (typeof prog.percent === "number" && prog.percent > 0) {
                    var scaled = 30 + Math.round((prog.percent / 100) * 55);
                    var elapsed = (Date.now() - transcribeStart) / 1000;
                    var eta = (prog.percent >= 5 && prog.percent < 100) ? Math.round(elapsed * (100 - prog.percent) / prog.percent) : null;
                    updateProgress("Transcribing", scaled, "Recognizing speech " + prog.percent + "%" + (eta !== null ? " · about " + formatEta(eta) + " left" : ""));
                } else if (prog.detail) {
                    updateProgress("Transcribing", 30, prog.detail);
                }
                if (prog.detectedLanguage) {
                    state.detectedLanguage = prog.detectedLanguage;
                    updateLanguageDisplay(prog.detectedLanguage, selectedLang === "auto");
                }
            });
        })
        .then(function (whisperResult) {
            updateProgress("Processing timestamps", 86, "Aligning words to the comp timeline...");
            var normalized = window.SE_Normalizer.normalize(whisperResult.raw);
            window.SE_Normalizer.remapTimes(normalized, job.scale || 1, job.offset || 0);
            normalized.source = { label: job.label, kind: job.kind };
            state.lastNormalizedTranscript = normalized;
            saveTranscriptForComp(normalized);

            if (window.SE_Diagnostics) {
                window.SE_Diagnostics.log("INFO", "Transcript ready", {
                    segments: normalized.segments.length,
                    preciseTiming: !!normalized.usedDtw,
                    dropped: normalized.dropped,
                    source: job.label
                });
            }

            var selectedLang = settings.transcriptionLanguage || settings.language || "auto";
            var isAuto = (selectedLang === "auto");
            var resolvedLang = whisperResult.detectedLanguage || normalized.language || state.detectedLanguage || (isAuto ? "en" : selectedLang);
            if (settings.translateToEnglish) resolvedLang = "en";
            state.detectedLanguage = resolvedLang;
            updateLanguageDisplay(resolvedLang, isAuto);

            if (!normalized.segments.length) {
                throw new Error("No speech was found in \"" + job.label + "\". Check the audio layer, or try another language setting.");
            }
            buildAndPlaceCaptions(normalized, options, tempInfo.jobDir, false);
        })
        .catch(function (pipelineErr) {
            failGeneration(friendlyError(pipelineErr.message), tempInfo ? tempInfo.jobDir : null);
        });
    }

    function formatEta(sec) {
        if (sec < 60) return sec + "s";
        var m = Math.floor(sec / 60), r = sec % 60;
        return m + "m " + (r < 10 ? "0" : "") + r + "s";
    }

    // Turn engine errors into something a video editor can act on
    function friendlyError(msg) {
        var m = String(msg || "Something went wrong.");
        if (/cancelled by user/i.test(m)) return "Cancelled.";
        if (/does not contain any stream|Output file #0 does not contain|matches no streams/i.test(m)) return "That file has no audio track to transcribe.";
        if (/No such file or directory|does not exist/i.test(m) && /Input media/i.test(m)) return "The media file can't be found. Was it moved or renamed? Relink it in After Effects.";
        if (/Invalid data found when processing input/i.test(m)) return "FFmpeg can't read this file format. Try converting it to MP4/WAV.";
        if (/ENOSPC/i.test(m)) return "Your disk is full - free some space and try again.";
        if (/whisper.*not found|model .* not found/i.test(m)) return m + " Open the About tab and run the checks.";
        return m;
    }

    /**
     * Steps 4-6: segment, quantize and create AE layers from a normalized transcript.
     * Used by a full generation and by "Rebuild Captions" (no re-transcription).
     */
    function buildAndPlaceCaptions(normalized, options, jobDir, isRebuild) {
        // Step 4: Segment into caption chunks
        updateProgress("Building captions", 88, "Applying natural speech segmentation...");
        var compFps = state.compInfo ? state.compInfo.frameRate : 30.0;
        var effectiveFps = window.SE_TimingEngine.resolveFps(state.settings.fpsSetting, compFps);
        var compDurationFrames = state.compInfo ? state.compInfo.durationFrames : Infinity;

        // Frame-based settings -> seconds for the segmentation engine
        var segSettings = Object.assign({}, state.settings, {
            minPauseSec: (Number(state.settings.minPauseFrames) || 8) / effectiveFps,
            minDurationSec: (Number(state.settings.minFrames) || 12) / effectiveFps,
            maxDurationSec: (Number(state.settings.maxFrames) || 60) / effectiveFps
        });
        // Sync offset is applied here (not stored in the transcript) so Rebuild picks up changes
        var offSec = (Number(state.settings.syncOffsetFrames) || 0) / effectiveFps;
        var source = normalized;
        if (offSec) {
            source = JSON.parse(JSON.stringify(normalized));
            window.SE_Normalizer.remapTimes(source, 1, offSec);
        }
        var rawCaptions = window.SE_SegmentationEngine.segment(source, segSettings);

        // Step 5: Quantize frame timing

        var finalCaptions = window.SE_TimingEngine.quantizeCaptions(rawCaptions, {
            fps: effectiveFps,
            minFrames: state.settings.minFrames,
            maxFrames: state.settings.maxFrames,
            compDurationFrames: compDurationFrames,
            closeGapFrames: state.settings.closeGapFrames,
            minGapFrames: state.settings.minGapFrames
        });

        state.lastGeneratedCaptions = finalCaptions;

        // Optional review step before any layer is created
        if (state.settings.reviewBeforeCreate && window.SE_Review && finalCaptions.length > 0) {
            updateProgress("Review captions", 92, "Check the captions, then click Create Layers.");
            var emojiOn = !!(getEmojiSettings().auto && window.SE_Emoji);
            if (emojiOn) preselectEmojis(finalCaptions, effectiveFps);
            window.SE_Review.open(finalCaptions, {
                emoji: emojiOn,
                emojiCustom: getEmojiSettings().custom,
                fps: effectiveFps,
                layoutOpts: segSettings,
                onJump: function (sec) {
                    if (csInterface) csInterface.evalScript("SE_setCompTime(" + Number(sec).toFixed(4) + ")", function () {});
                },
                onConfirm: function (edited) {
                    state.lastGeneratedCaptions = edited;
                    createAeLayers(edited, options, jobDir, isRebuild);
                },
                onCancel: function () {
                    state.isProcessing = false;
                    setGenerationUiState(false);
                    updateProgress("Cancelled", 0, "No layers created. Use Rebuild Captions to review again.");
                    if (dom.rebuildBtn && state.lastNormalizedTranscript) dom.rebuildBtn.style.display = "inline-flex";
                    if (jobDir) window.SE_Bridge.cleanTempDir(jobDir);
                }
            });
            return;
        }

        createAeLayers(finalCaptions, options, jobDir, isRebuild);
    }

    /**
     * Step 6: create the After Effects text layers
     */
    function createAeLayers(finalCaptions, options, jobDir, isRebuild) {
        // Step 6: Create After Effects text layers
        updateProgress("Creating AE layers", 94, "Generating " + finalCaptions.length + " editable text layers...");

        if (!csInterface) {
            // Standalone mode completion
            updateProgress("Finished", 100, "Generated " + finalCaptions.length + " captions (Standalone mode).");
            finishGeneration(jobDir, isRebuild);
            return;
        }

        var styleSource = (state.settings.styleSource === "custom") ? "custom" : "ae_default";

        var currentStyle = Object.assign({}, state.settings.style, {
            styleSource: styleSource,
            textPosition: state.settings.textPosition || (state.settings.style && state.settings.style.textPosition) || "bottom",
            positionMode: state.settings.textPosition || (state.settings.style && state.settings.style.positionMode) || "bottom",
            layerSpacingEnabled: (state.settings.layerSpacingEnabled !== undefined) ? !!state.settings.layerSpacingEnabled : !!(state.settings.style && state.settings.style.layerSpacingEnabled),
            layerSpacing: (state.settings.layerSpacing !== undefined) ? Number(state.settings.layerSpacing) : 10
        });

        var aePayload = {
            captions: finalCaptions,
            style: currentStyle,
            options: {
                replaceExisting: !!options.replaceExisting,
                createGroupNull: state.settings.createCaptionFolder,
                layerNaming: state.settings.layerNaming || "text"
            }
        };

        var payloadJsonString = JSON.stringify(aePayload);

        // Escape string for ExtendScript evalScript
        var safePayload = payloadJsonString.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        var script = "SE_createCaptionLayers('" + safePayload + "')";

        afterPaint(function () { csInterface.evalScript(script, function (aeRes) {
            try {
                var resObj = JSON.parse(aeRes);
                if (resObj.success) {
                    updateProgress("Finished", 100, resObj.message || "Captions successfully created!");
                    finishGeneration(jobDir, isRebuild);
                    if (getEmojiSettings().auto) {
                        var chosen = finalCaptions.length && finalCaptions[0]._emojiChosen ? finalCaptions : null;
                        setTimeout(function () { runEmojiPass(chosen); }, 400);
                    }
                } else {
                    failGeneration("After Effects error: " + resObj.error, jobDir);
                }
            } catch (jsonErr) {
                failGeneration("AE script returned invalid JSON: " + aeRes, jobDir);
            }
        }); });
    }

    /**
     * Rebuild captions from the cached transcript with the current rules
     */
    function startCaptionRebuild() {
        if (state.isProcessing) return;
        if (!state.lastNormalizedTranscript) {
            showToast("Generate captions once first - the rebuild reuses that transcript.", "error");
            return;
        }
        if (!checkPlanAllowsGeneration()) return;

        state.pendingRebuild = true;
        if (csInterface) {
            // Re-read the comp first: fps/duration may have changed, and each comp has its own transcript
            refreshSourceInfo(function () {
                if (!state.lastNormalizedTranscript) {
                    state.pendingRebuild = false;
                    showToast("No transcript for this comp yet - generate first.", "error");
                    return;
                }
                csInterface.evalScript("SE_detectExistingCaptions()", function (res) {
                    try {
                        var data = JSON.parse(res);
                        if (data.hasCaptions) {
                            showDuplicateModal();
                            return;
                        }
                    } catch (e) {}
                    runPendingJob({ replaceExisting: false });
                });
            });
        } else {
            runPendingJob({ replaceExisting: false });
        }
    }

    function runPendingJob(options) {
        if (state.pendingRebuild) {
            state.pendingRebuild = false;
            state.isProcessing = true;
            setGenerationUiState(true);
            updateProgress("Building captions", 80, "Re-applying caption rules to the last transcript...");
            try {
                buildAndPlaceCaptions(state.lastNormalizedTranscript, options, null, true);
            } catch (eRb) {
                failGeneration("Rebuild failed: " + eRb.message, null);
            }
        } else {
            proceedWithGeneration(options);
        }
    }

    function cancelGeneration() {
        if (!state.isProcessing) return;
        if (window.SE_Review && window.SE_Review.isOpen()) window.SE_Review.close();
        window.SE_Bridge.cancel();
        state.isProcessing = false;
        updateProgress("Cancelled", 0, "Operation cancelled by user.");
        showToast("Caption generation cancelled.", "info");
        setTimeout(function () {
            resetProgressUi();
            setGenerationUiState(false);
        }, 1200);
    }

    function finishGeneration(jobDir, isRebuild) {
        state.isProcessing = false;
        setGenerationUiState(false);
        if (dom.rebuildBtn && state.lastNormalizedTranscript) {
            dom.rebuildBtn.style.display = "inline-flex";
        }
        var licStatus = window.SE_LicenseManager.getStatus();
        if (!licStatus.isPro && !isRebuild) {
            window.SE_LicenseManager.recordGeneration();
        }
        updateLicenseUi();

        // Clean temp files automatically
        if (jobDir) {
            window.SE_Bridge.cleanTempDir(jobDir);
        }

        showToast("Caption generation completed successfully!", "success");
    }

    function failGeneration(errorMsg, jobDir) {
        // The user pressed Cancel: the killed process rejects, but that is not an error
        if (state.currentStage === "Cancelled" && window.SE_Bridge && window.SE_Bridge.isCancelled) {
            state.isProcessing = false;
            if (jobDir) window.SE_Bridge.cleanTempDir(jobDir);
            return;
        }
        state.isProcessing = false;
        setGenerationUiState(false);
        updateProgress("Error", 0, errorMsg);
        showToast(errorMsg, "error");
        window.SE_Diagnostics.log("ERROR", "Generation failed", errorMsg);

        if (jobDir) {
            window.SE_Bridge.cleanTempDir(jobDir);
        }
    }

    function updateProgress(stage, percent, detail) {
        state.currentStage = stage;
        state.progressPercent = percent;
        dom.progressStage.textContent = stage;
        dom.progressBar.style.width = percent + "%";
        dom.progressPercent.textContent = percent + "%";
        dom.progressDetail.textContent = detail || "";
        updateGenerateButtonProgress();
    }

    // The progress card sits below the sticky Generate bar, so mirror the stage
    // and percentage on the button itself where the user is looking.
    function updateGenerateButtonProgress() {
        var label = document.getElementById('generate-btn-label');
        var bar = document.getElementById('gen-btn-progress');
        if (!label) return;
        if (state.isProcessing) {
            var pct = Math.max(0, Math.min(100, Math.round(state.progressPercent || 0)));
            label.textContent = String(state.currentStage || "Working").toUpperCase() + (pct > 0 && pct < 100 ? "  " + pct + "%" : "");
            if (bar) bar.style.width = pct + "%";
            dom.generateBtn.classList.add('is-busy');
        } else {
            label.textContent = "GENERATE CAPTIONS";
            if (bar) bar.style.width = "0";
            dom.generateBtn.classList.remove('is-busy');
        }
    }

    // Run fn after the panel has painted. After Effects stops redrawing the panel
    // while a long ExtendScript call runs, so state changes ("Applying...", closing
    // the review list) must reach the screen before the call starts.
    function afterPaint(fn) {
        var done = false;
        var run = function () { if (!done) { done = true; fn(); } };
        try { window.requestAnimationFrame(function () { setTimeout(run, 40); }); } catch (e) {}
        setTimeout(run, 150);
    }

    function setGenerationUiState(processing) {
        dom.generateBtn.disabled = processing;
        dom.generateBtn.style.opacity = processing ? "0.85" : "1.0";
        updateGenerateButtonProgress();
        if (dom.rebuildBtn) {
            dom.rebuildBtn.disabled = processing;
            dom.rebuildBtn.style.opacity = processing ? "0.6" : "1.0";
        }
        dom.progressCard.style.display = "block";
        var cancelBtn = document.getElementById('cancel-job-btn');
        if (cancelBtn) cancelBtn.style.visibility = processing ? "visible" : "hidden";
    }

    function resetProgressUi() {
        dom.progressBar.style.width = "0%";
        dom.progressPercent.textContent = "0%";
        dom.progressStage.textContent = "Ready";
        dom.progressDetail.textContent = "";
        if (dom.detectedLangBadge) dom.detectedLangBadge.style.display = "none";
        if (dom.languageResultDisplay) dom.languageResultDisplay.style.display = "none";
        setGenerationUiState(false);
    }

    function formatLanguageDisplay(langCodeOrName, isAutoDetect) {
        if (!langCodeOrName) langCodeOrName = "en";
        var key = String(langCodeOrName).trim().toLowerCase();
        var lookup = {
            en: "English", english: "English",
            bn: "Bangla", bengali: "Bangla", bangla: "Bangla",
            es: "Spanish", spanish: "Spanish",
            fr: "French", french: "French",
            de: "German", german: "German",
            ar: "Arabic", arabic: "Arabic",
            hi: "Hindi", hindi: "Hindi",
            pt: "Portuguese", portuguese: "Portuguese",
            it: "Italian", italian: "Italian",
            ja: "Japanese", japanese: "Japanese",
            ko: "Korean", korean: "Korean",
            zh: "Chinese", chinese: "Chinese"
        };
        var name = lookup[key] || (key.charAt(0).toUpperCase() + key.slice(1));
        if (isAutoDetect) {
            return "Detected language: " + name;
        } else {
            return "Language: " + name;
        }
    }

    function updateLanguageDisplay(langCodeOrName, isAutoDetect) {
        var text = formatLanguageDisplay(langCodeOrName, isAutoDetect);
        if (dom.detectedLangBadge) {
            dom.detectedLangBadge.textContent = text;
            dom.detectedLangBadge.style.display = "inline-block";
        }
        if (dom.languageResultDisplay && dom.languageResultText) {
            dom.languageResultText.textContent = text;
            dom.languageResultDisplay.style.display = "inline-flex";
        }
    }

    // Modal helpers
    function showUpgradeModal(reason) {
        dom.upgradeReason.textContent = reason;
        dom.upgradeModal.classList.add('active');
    }
    function closeUpgradeModal() {
        dom.upgradeModal.classList.remove('active');
    }

    function showDuplicateModal() {
        dom.duplicateModal.classList.add('active');
    }
    function closeDuplicateModal() {
        dom.duplicateModal.classList.remove('active');
    }

    // Toast notifications
    function showToast(msg, type) {
        var toast = document.createElement('div');
        toast.className = 'toast toast-' + (type || 'info');
        toast.textContent = msg;
        dom.toastContainer.appendChild(toast);
        setTimeout(function () {
            toast.classList.add('show');
        }, 10);
        setTimeout(function () {
            toast.classList.remove('show');
            setTimeout(function () {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }, 300);
        }, 3500);
    }

    // Generate tab controls synchronizer
    function bindGenerateInputs() {
        if (dom.genLangSelect) {
            dom.genLangSelect.addEventListener('change', function () {
                state.settings.transcriptionLanguage = this.value;
                state.settings.language = this.value;
                saveCurrentSettings();
                updateCardSummaries();
            });
        }

        // Speech recognition options
        var speechToggles = [
            [dom.preciseToggle, 'preciseTiming'], [dom.suppressToggle, 'suppressNonSpeech'],
            [dom.voiceBoostToggle, 'voiceBoost'], [dom.vadToggle, 'useVad'],
            [dom.translateToggle, 'translateToEnglish'], [dom.workAreaToggle, 'workAreaOnly']
        ];
        speechToggles.forEach(function (t) {
            if (!t[0]) return;
            t[0].addEventListener('change', function () {
                state.settings[t[1]] = this.checked;
                saveCurrentSettings();
                updateCardSummaries();
            });
        });
        if (dom.modelSelect) {
            dom.modelSelect.addEventListener('change', function () {
                state.settings.modelFile = this.value;
                if (window.SE_Bridge && window.SE_Bridge.setPreferredModel) window.SE_Bridge.setPreferredModel(this.value);
                saveCurrentSettings();
                updateCardSummaries();
            });
        }
        if (dom.qualitySelect) {
            dom.qualitySelect.addEventListener('change', function () {
                state.settings.transcriptionQuality = this.value;
                saveCurrentSettings();
                updateCardSummaries();
            });
        }
        if (dom.vocabularyInput) {
            dom.vocabularyInput.addEventListener('input', function () {
                state.settings.vocabulary = this.value;
                saveCurrentSettings();
            });
        }
        if (dom.audioLayerSelect) {
            dom.audioLayerSelect.addEventListener('change', function () {
                state.selectedAudioLayer = (this.value === "mix") ? "mix" : parseInt(this.value, 10);
            });
        }
        if (dom.importSrtBtn) {
            dom.importSrtBtn.addEventListener('click', importSubtitleFile);
        }

        // Live layout preview + summaries follow every layout/timing change
        var layoutRoots = [dom.genLayoutSection, dom.timingTab, dom.advancedTab];
        layoutRoots.forEach(function (root) {
            if (!root) return;
            root.addEventListener('input', scheduleLayoutPreview);
            root.addEventListener('change', scheduleLayoutPreview);
            root.addEventListener('click', function (e) {
                if (e.target.closest && e.target.closest('.preset-btn')) scheduleLayoutPreview();
            });
        });

        if (dom.genPosBtns) {
            dom.genPosBtns.forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var pos = this.getAttribute('data-pos');
                    state.settings.textPosition = pos;
                    state.settings.style.textPosition = pos;
                    state.settings.style.positionMode = pos;
                    dom.genPosBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-pos') === pos); });
                    dom.posBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-pos') === pos); });
                    saveCurrentSettings();
                });
            });
        }

        if (dom.genLayerSpacingToggle) {
            dom.genLayerSpacingToggle.addEventListener('change', function () {
                var enabled = this.checked;
                state.settings.layerSpacingEnabled = enabled;
                state.settings.style.layerSpacingEnabled = enabled;
                if (dom.genLayerSpacingContainer) dom.genLayerSpacingContainer.style.display = enabled ? "block" : "none";
                if (dom.genLayerSpacingStatus) dom.genLayerSpacingStatus.textContent = enabled ? "Layer Spacing: ON" : "Layer Spacing: OFF";
                if (dom.styleLayerSpacingToggle) dom.styleLayerSpacingToggle.checked = enabled;
                if (dom.styleLayerSpacingContainer) dom.styleLayerSpacingContainer.style.display = enabled ? "block" : "none";
                if (dom.styleLayerSpacingStatus) dom.styleLayerSpacingStatus.textContent = enabled ? "Layer Spacing: ON" : "Layer Spacing: OFF";
                saveCurrentSettings();
            });
        }

        function setLayerSpacing(val) {
            val = parseInt(val, 10);
            if (isNaN(val)) val = 10;
            if (val < 0) val = 0;
            if (val > 200) val = 200;
            state.settings.layerSpacing = val;
            state.settings.style.layerSpacing = val;
            if (dom.genLayerSpacingNum) dom.genLayerSpacingNum.value = val;
            if (dom.genLayerSpacingSlider) dom.genLayerSpacingSlider.value = val;
            if (dom.styleLayerSpacingSlider) dom.styleLayerSpacingSlider.value = val;
            if (dom.styleLayerSpacingVal) dom.styleLayerSpacingVal.textContent = val + "px";
            saveCurrentSettings();
        }

        if (dom.genLayerSpacingNum) {
            dom.genLayerSpacingNum.addEventListener('input', function () {
                setLayerSpacing(this.value);
            });
        }

        if (dom.genLayerSpacingSlider) {
            dom.genLayerSpacingSlider.addEventListener('input', function () {
                setLayerSpacing(this.value);
            });
        }

        if (dom.styleLayerSpacingToggle) {
            dom.styleLayerSpacingToggle.addEventListener('change', function () {
                var enabled = this.checked;
                state.settings.layerSpacingEnabled = enabled;
                state.settings.style.layerSpacingEnabled = enabled;
                if (dom.genLayerSpacingToggle) dom.genLayerSpacingToggle.checked = enabled;
                if (dom.genLayerSpacingContainer) dom.genLayerSpacingContainer.style.display = enabled ? "block" : "none";
                if (dom.genLayerSpacingStatus) dom.genLayerSpacingStatus.textContent = enabled ? "Layer Spacing: ON" : "Layer Spacing: OFF";
                if (dom.styleLayerSpacingContainer) dom.styleLayerSpacingContainer.style.display = enabled ? "block" : "none";
                if (dom.styleLayerSpacingStatus) dom.styleLayerSpacingStatus.textContent = enabled ? "Layer Spacing: ON" : "Layer Spacing: OFF";
                saveCurrentSettings();
            });
        }

        if (dom.styleLayerSpacingSlider) {
            dom.styleLayerSpacingSlider.addEventListener('input', function () {
                setLayerSpacing(this.value);
            });
        }
    }

    // Style and settings synchronizers
    function bindStyleInputs() {
        bindStyleExtras();
        dom.fontSizeInput.addEventListener('input', function () {
            state.settings.style.fontSize = parseInt(this.value, 10);
            dom.fontSizeVal.textContent = this.value + "px";
            saveCurrentSettings();
        });

        dom.fillColorInput.addEventListener('input', function () {
            state.settings.style.fillColor = this.value;
            dom.fillColorHex.textContent = this.value.toUpperCase();
            saveCurrentSettings();
        });

        dom.strokeToggle.addEventListener('change', function () {
            state.settings.style.applyStroke = this.checked;
            saveCurrentSettings();
        });

        dom.strokeWidthInput.addEventListener('input', function () {
            state.settings.style.strokeWidth = parseInt(this.value, 10);
            dom.strokeWidthVal.textContent = this.value + "px";
            saveCurrentSettings();
        });

        dom.strokeColorInput.addEventListener('input', function () {
            state.settings.style.strokeColor = this.value;
            dom.strokeColorHex.textContent = this.value.toUpperCase();
            saveCurrentSettings();
        });

        dom.trackingInput.addEventListener('input', function () {
            state.settings.style.tracking = parseInt(this.value, 10);
            dom.trackingVal.textContent = this.value;
            saveCurrentSettings();
        });

        dom.alignBtns.forEach(function (btn) {
            btn.addEventListener('click', function () {
                var align = this.getAttribute('data-align');
                state.settings.style.alignment = align;
                dom.alignBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-align') === align); });
                saveCurrentSettings();
            });
        });

        dom.posBtns.forEach(function (btn) {
            btn.addEventListener('click', function () {
                var pos = this.getAttribute('data-pos');
                state.settings.textPosition = pos;
                state.settings.style.textPosition = pos;
                state.settings.style.positionMode = pos;
                dom.posBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-pos') === pos); });
                dom.genPosBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-pos') === pos); });
                saveCurrentSettings();
            });
        });

        dom.safeMarginSelect.addEventListener('change', function () {
            state.settings.style.safeMargin = parseInt(this.value, 10);
            saveCurrentSettings();
        });

        dom.bgBoxToggle.addEventListener('change', function () {
            state.settings.style.bgBox = this.checked;
            saveCurrentSettings();
        });

        dom.bgColorInput.addEventListener('input', function () {
            state.settings.style.bgColor = this.value;
            saveCurrentSettings();
        });

        dom.bgOpacityInput.addEventListener('input', function () {
            state.settings.style.bgOpacity = parseInt(this.value, 10);
            dom.bgOpacityVal.textContent = this.value + "%";
            saveCurrentSettings();
        });

        if (dom.fontInput) {
            dom.fontInput.addEventListener('change', function () {
                state.settings.style.font = this.value;
                saveCurrentSettings();
            });
        }

        if (dom.savePresetBtn) {
            dom.savePresetBtn.addEventListener('click', function () {
                var name = prompt("Enter a name for this custom preset:", "My Preset");
                if (name) {
                    window.SE_PresetsManager.saveCustomPreset(name, state.settings.style);
                    showToast("Saved custom preset: " + name, "success");
                }
            });
        }
    }

    // Read a number input safely: empty/invalid -> fallback, clamped to [min, max]
    function readInt(input, fallback, min, max) {
        var v = parseInt(input.value, 10);
        if (isNaN(v)) return fallback;
        if (min !== undefined && v < min) v = min;
        if (max !== undefined && v > max) v = max;
        return v;
    }

    function bindTimingInputs() {
        dom.maxCharsInput.addEventListener('input', function () {
            state.settings.maxChars = readInt(this, 32, 1, 500);
            saveCurrentSettings();
        });
        dom.maxWordsInput.addEventListener('input', function () {
            state.settings.maxWords = readInt(this, 6, 1, 100);
            saveCurrentSettings();
        });
        dom.minFramesInput.addEventListener('input', function () {
            state.settings.minFrames = readInt(this, 12, 1, 600);
            saveCurrentSettings();
        });
        dom.maxFramesInput.addEventListener('input', function () {
            state.settings.maxFrames = readInt(this, 60, 1, 1800);
            saveCurrentSettings();
        });
        dom.fpsSelect.addEventListener('change', function () {
            state.settings.fpsSetting = this.value;
            saveCurrentSettings();
        });
        dom.consistentToggle.addEventListener('change', function () {
            state.settings.keepStructureConsistent = this.checked;
            saveCurrentSettings();
        });
        dom.maxCharsLineInput.addEventListener('input', function () {
            state.settings.maxCharsPerLine = readInt(this, 0, 0, 200);
            saveCurrentSettings();
        });
        dom.lineBreakSelect.addEventListener('change', function () {
            state.settings.lineBreakMode = this.value;
            saveCurrentSettings();
        });
        dom.closeGapInput.addEventListener('input', function () {
            state.settings.closeGapFrames = readInt(this, 0, 0, 60);
            saveCurrentSettings();
        });
        dom.minGapInput.addEventListener('input', function () {
            state.settings.minGapFrames = readInt(this, 0, 0, 30);
            saveCurrentSettings();
        });

        // Quick presets
        dom.presetGrid.addEventListener('click', function (e) {
            var btn = e.target.closest ? e.target.closest('.preset-btn') : null;
            if (!btn) return;
            applyTimingPreset(btn.getAttribute('data-preset'));
        });
        // Any manual change in the Timing tab means "custom" (no preset active)
        var markCustom = function (e) {
            if (dom.presetGrid.contains(e.target)) return;
            if (state.settings.timingPreset) {
                state.settings.timingPreset = "";
                saveCurrentSettings();
                updatePresetButtons();
            }
        };
        dom.timingTab.addEventListener('input', markCustom);
        dom.timingTab.addEventListener('change', markCustom);
        if (dom.genLayoutSection) {
            dom.genLayoutSection.addEventListener('input', markCustom);
            dom.genLayoutSection.addEventListener('change', markCustom);
        }
    }

    function bindAdvancedInputs() {
        dom.removeFillersToggle.addEventListener('change', function () {
            state.settings.removeFillerWords = this.checked;
            saveCurrentSettings();
        });
        dom.normPunctToggle.addEventListener('change', function () {
            state.settings.normalizePunctuation = this.checked;
            saveCurrentSettings();
        });
        dom.capSentencesToggle.addEventListener('change', function () {
            state.settings.capitalizeSentences = this.checked;
            saveCurrentSettings();
        });
        dom.removeRepeatsToggle.addEventListener('change', function () {
            state.settings.removeRepeatedWords = this.checked;
            saveCurrentSettings();
        });
        dom.preserveWordingToggle.addEventListener('change', function () {
            state.settings.preserveSpeakerWording = this.checked;
            saveCurrentSettings();
        });
        dom.maxLinesSelect.addEventListener('change', function () {
            state.settings.maxLines = parseInt(this.value, 10);
            saveCurrentSettings();
        });
        dom.maxWordsLineInput.addEventListener('input', function () {
            state.settings.maxWordsPerLine = readInt(this, 0, 0, 50);
            saveCurrentSettings();
        });
        dom.removeFillersToggle.addEventListener('change', function () {
            dom.fillerContainer.style.display = this.checked ? "block" : "none";
        });
        dom.fillerWordsInput.addEventListener('input', function () {
            state.settings.fillerWords = this.value;
            saveCurrentSettings();
        });
        dom.censorToggle.addEventListener('change', function () {
            state.settings.censorEnabled = this.checked;
            dom.censorControls.style.display = this.checked ? "block" : "none";
            saveCurrentSettings();
        });
        dom.censorWordsInput.addEventListener('input', function () {
            state.settings.censorWords = this.value;
            saveCurrentSettings();
        });
        dom.censorStyleSelect.addEventListener('change', function () {
            state.settings.censorStyle = this.value;
            saveCurrentSettings();
        });
        dom.textCaseSelect.addEventListener('change', function () {
            state.settings.textCase = this.value;
            saveCurrentSettings();
        });
        dom.punctuationSelect.addEventListener('change', function () {
            state.settings.punctuationMode = this.value;
            saveCurrentSettings();
        });
        dom.minPauseInput.addEventListener('input', function () {
            state.settings.minPauseFrames = readInt(this, 8, 1, 120);
            saveCurrentSettings();
        });
        dom.createFolderToggle.addEventListener('change', function () {
            state.settings.createCaptionFolder = this.checked;
            saveCurrentSettings();
        });

        dom.clearTempBtn.addEventListener('click', function () {
            var res = window.SE_Bridge.clearAllTempFiles();
            if (res.success) {
                showToast("Cleared " + res.count + " temporary items.", "success");
            } else {
                showToast("Could not clear temp files: " + res.error, "error");
            }
        });

        dom.resetSettingsBtn.addEventListener('click', function () {
            if (confirm("Reset all settings to default values?")) {
                state.settings = window.SE_PresetsManager.resetSettings();
                syncSettingsToUi();
                showToast("Settings reset to defaults.", "info");
            }
        });
    }

    function applyPreset(presetKey) {
        var style = window.SE_PresetsManager.getPresetStyle(presetKey);
        state.settings.style = style;
        state.settings.activePreset = presetKey;
        if (style.textPosition) {
            state.settings.textPosition = style.textPosition;
        } else if (style.positionMode) {
            state.settings.textPosition = style.positionMode;
        }

        var newSource = (presetKey === "clean") ? "ae_default" : "custom";
        setStyleSource(newSource);

        dom.presetChips.forEach(function (c) {
            c.classList.toggle('active', c.getAttribute('data-preset') === presetKey);
        });

        syncSettingsToUi();
        saveCurrentSettings();
        showToast("Applied preset: " + (style.name || presetKey), "info");
    }

    function syncSettingsToUi() {
        // Style Mode
        var currentSrc = (state.settings.styleSource === "custom") ? "custom" : "ae_default";
        setStyleSource(currentSrc);

        // Transcription Language
        var lang = state.settings.transcriptionLanguage || state.settings.language || "auto";
        if (dom.genLangSelect) {
            dom.genLangSelect.value = lang;
        }
        if (dom.qualitySelect) dom.qualitySelect.value = state.settings.transcriptionQuality || "best";
        if (dom.vocabularyInput) dom.vocabularyInput.value = state.settings.vocabulary || "";
        if (dom.preciseToggle) dom.preciseToggle.checked = state.settings.preciseTiming !== false;
        if (dom.suppressToggle) dom.suppressToggle.checked = state.settings.suppressNonSpeech !== false;
        if (dom.voiceBoostToggle) dom.voiceBoostToggle.checked = !!state.settings.voiceBoost;
        if (dom.translateToggle) dom.translateToggle.checked = !!state.settings.translateToEnglish;
        if (dom.workAreaToggle) dom.workAreaToggle.checked = !!state.settings.workAreaOnly;
        if (dom.syncOffsetInput) dom.syncOffsetInput.value = state.settings.syncOffsetFrames || 0;
        if (dom.layerNamingSelect) dom.layerNamingSelect.value = state.settings.layerNaming || "text";
        syncVadAvailability();
        renderModelOptions();

        // Text Position
        var pos = state.settings.textPosition || (state.settings.style && state.settings.style.textPosition) || "bottom";
        if (dom.genPosBtns) {
            dom.genPosBtns.forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-pos') === pos);
            });
        }
        if (dom.posBtns) {
            dom.posBtns.forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-pos') === pos);
            });
        }

        // Layer Spacing
        var spacingEnabled = !!state.settings.layerSpacingEnabled;
        var spacingVal = (state.settings.layerSpacing !== undefined) ? parseInt(state.settings.layerSpacing, 10) : 10;
        if (isNaN(spacingVal)) spacingVal = 10;

        if (dom.genLayerSpacingToggle) {
            dom.genLayerSpacingToggle.checked = spacingEnabled;
        }
        if (dom.genLayerSpacingContainer) {
            dom.genLayerSpacingContainer.style.display = spacingEnabled ? "block" : "none";
        }
        if (dom.genLayerSpacingStatus) {
            dom.genLayerSpacingStatus.textContent = spacingEnabled ? "Layer Spacing: ON" : "Layer Spacing: OFF";
        }
        if (dom.genLayerSpacingNum) {
            dom.genLayerSpacingNum.value = spacingVal;
        }
        if (dom.genLayerSpacingSlider) {
            dom.genLayerSpacingSlider.value = spacingVal;
        }

        if (dom.styleLayerSpacingToggle) {
            dom.styleLayerSpacingToggle.checked = spacingEnabled;
        }
        if (dom.styleLayerSpacingContainer) {
            dom.styleLayerSpacingContainer.style.display = spacingEnabled ? "block" : "none";
        }
        if (dom.styleLayerSpacingStatus) {
            dom.styleLayerSpacingStatus.textContent = spacingEnabled ? "Layer Spacing: ON" : "Layer Spacing: OFF";
        }
        if (dom.styleLayerSpacingSlider) {
            dom.styleLayerSpacingSlider.value = spacingVal;
        }
        if (dom.styleLayerSpacingVal) {
            dom.styleLayerSpacingVal.textContent = spacingVal + "px";
        }

        syncStyleToUi();

        // Timing
        dom.maxCharsInput.value = state.settings.maxChars;
        dom.maxWordsInput.value = state.settings.maxWords;
        dom.minFramesInput.value = state.settings.minFrames;
        dom.maxFramesInput.value = state.settings.maxFrames;
        dom.fpsSelect.value = state.settings.fpsSetting;
        dom.consistentToggle.checked = state.settings.keepStructureConsistent;
        dom.maxCharsLineInput.value = state.settings.maxCharsPerLine || 0;
        dom.lineBreakSelect.value = state.settings.lineBreakMode || "balanced";
        dom.closeGapInput.value = state.settings.closeGapFrames || 0;
        dom.minGapInput.value = state.settings.minGapFrames || 0;
        if (dom.reviewToggle) dom.reviewToggle.checked = !!state.settings.reviewBeforeCreate;
        updatePresetButtons();

        // Advanced
        dom.removeFillersToggle.checked = state.settings.removeFillerWords;
        dom.normPunctToggle.checked = state.settings.normalizePunctuation;
        dom.capSentencesToggle.checked = state.settings.capitalizeSentences;
        dom.removeRepeatsToggle.checked = state.settings.removeRepeatedWords;
        dom.preserveWordingToggle.checked = state.settings.preserveSpeakerWording;
        dom.maxLinesSelect.value = state.settings.maxLines;
        dom.maxWordsLineInput.value = state.settings.maxWordsPerLine;
        dom.minPauseInput.value = state.settings.minPauseFrames;
        dom.textCaseSelect.value = state.settings.textCase || "as_spoken";
        dom.punctuationSelect.value = state.settings.punctuationMode || "keep";
        dom.fillerWordsInput.value = (state.settings.fillerWords !== undefined && state.settings.fillerWords !== null)
            ? state.settings.fillerWords
            : window.SE_SegmentationEngine.DEFAULT_FILLERS;
        dom.fillerContainer.style.display = state.settings.removeFillerWords ? "block" : "none";
        dom.censorToggle.checked = !!state.settings.censorEnabled;
        dom.censorControls.style.display = state.settings.censorEnabled ? "block" : "none";
        dom.censorWordsInput.value = state.settings.censorWords || "";
        dom.censorStyleSelect.value = state.settings.censorStyle || "first";
        syncAnimateToUi();
        dom.createFolderToggle.checked = state.settings.createCaptionFolder;
        try { syncEmojiToUi(); } catch (eEmoji) {}
    }

    function syncStyleToUi() {
        var s = state.settings.style;

        // Sync font family & style selectors if custom has a font
        var fam = s.fontFamily || state.currentFontFamily || "";
        var fStyle = s.fontStyle || state.currentFontStyle || "Regular";
        state.currentFontFamily = fam;
        state.currentFontStyle = fStyle;

        if (dom.fontFamilySearch) {
            dom.fontFamilySearch.value = fam;
        }
        if (fam) {
            populateFontStylesForFamily(fam, fStyle);
        }

        if (dom.fontInput) dom.fontInput.value = s.font || "";
        if (dom.fontPostscriptBadge) dom.fontPostscriptBadge.textContent = s.font || "--";

        dom.fontSizeInput.value = s.fontSize || 48;
        dom.fontSizeVal.textContent = (s.fontSize || 48) + "px";
        dom.fillColorInput.value = s.fillColor || "#FFFFFF";
        dom.fillColorHex.textContent = (s.fillColor || "#FFFFFF").toUpperCase();
        dom.strokeToggle.checked = !!s.applyStroke;
        dom.strokeWidthInput.value = s.strokeWidth || 4;
        dom.strokeWidthVal.textContent = (s.strokeWidth || 4) + "px";
        dom.strokeColorInput.value = s.strokeColor || "#000000";
        dom.strokeColorHex.textContent = (s.strokeColor || "#000000").toUpperCase();
        dom.trackingInput.value = s.tracking || 0;
        dom.trackingVal.textContent = s.tracking || 0;

        dom.alignBtns.forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-align') === (s.alignment || "center"));
        });

        var pos = state.settings.textPosition || s.textPosition || s.positionMode || "bottom";
        dom.posBtns.forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-pos') === pos);
        });
        if (dom.genPosBtns) {
            dom.genPosBtns.forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-pos') === pos);
            });
        }

        dom.safeMarginSelect.value = s.safeMargin || 10;
        dom.bgBoxToggle.checked = !!s.bgBox;
        if (dom.styleBgboxControls) {
            dom.styleBgboxControls.style.display = s.bgBox ? "block" : "none";
        }
        dom.bgColorInput.value = s.bgColor || "#000000";
        dom.bgOpacityInput.value = s.bgOpacity || 60;
        dom.bgOpacityVal.textContent = (s.bgOpacity || 60) + "%";
        if (dom.scaleCompToggle) dom.scaleCompToggle.checked = s.scaleWithComp !== false;
        if (dom.shadowToggle) {
            dom.shadowToggle.checked = !!s.dropShadow;
            dom.shadowControls.style.display = s.dropShadow ? "block" : "none";
            dom.shadowColor.value = s.shadowColor || "#000000";
            [[dom.shadowOpacity, 'shadowOpacity', '%', 60], [dom.shadowDistance, 'shadowDistance', 'px', 4], [dom.shadowSoftness, 'shadowSoftness', 'px', 12]].forEach(function (f) {
                var v = (s[f[1]] !== undefined) ? s[f[1]] : f[3];
                f[0].value = v;
                var lbl = document.getElementById(f[0].id + '-val');
                if (lbl) lbl.textContent = v + f[2];
            });
        }
        if (dom.presetChips) {
            dom.presetChips.forEach(function (c) { c.classList.toggle('active', c.getAttribute('data-preset') === state.settings.activePreset); });
        }
        updateGenTabStyleIndicator();
    }

    // ==========================================
    // ANIMATE TAB (independent of caption generation)
    // ==========================================

    var ANIM_FIELDS = [
        // [element id suffix, settings key, kind]
        ['in-style', 'inStyle', 'sel'], ['in-by', 'inBy', 'sel'], ['in-easing', 'inEasing', 'sel'], ['in-order', 'inOrder', 'sel'],
        ['in-frames', 'inFrames', 'int', 12, 1, 240], ['in-overlap', 'inOverlap', 'int', 60, 0, 95],
        ['out-style', 'outStyle', 'sel'], ['out-by', 'outBy', 'sel'], ['out-easing', 'outEasing', 'sel'], ['out-order', 'outOrder', 'sel'],
        ['out-frames', 'outFrames', 'int', 6, 1, 240], ['out-overlap', 'outOverlap', 'int', 60, 0, 95],
        ['loop-style', 'loopStyle', 'sel'], ['loop-by', 'loopBy', 'sel'],
        ['loop-intensity', 'loopIntensity', 'int', 0, 0, 200], ['loop-speed', 'loopSpeed', 'float', 1, 0.1, 10],
        ['sync-mode', 'syncMode', 'sel'], ['sync-color', 'syncColor', 'color'], ['sync-pop', 'syncPop', 'int', 115, 100, 200],
        ['reveal-style', 'revealStyle', 'sel'],
        ['emph-toggle', 'emphEnabled', 'bool'], ['emph-words', 'emphWords', 'text'], ['emph-numbers', 'emphNumbers', 'bool'],
        ['emph-color', 'emphColor', 'color'], ['emph-scale', 'emphScale', 'int', 100, 50, 200],
        ['distance', 'distance', 'int', 40, 0, 2000],
        ['replace-toggle', 'replace', 'bool']
    ];

    function animEl(suffix) { return document.getElementById('anim-' + suffix); }

    function getAnimSettings() {
        var defaults = window.SE_PresetsManager.DEFAULT_SETTINGS.anim || {};
        var cur = state.settings.anim || {};
        // v1.0 -> v1.1 migration (single easing + random toggle)
        if (cur.easing && !cur.inEasing) {
            cur.inEasing = cur.outEasing = ({ ease_out: "smooth", smooth: "inout", linear: "linear" })[cur.easing] || "smooth";
            if (cur.random) cur.inOrder = cur.outOrder = "random";
            delete cur.easing; delete cur.random;
        }
        state.settings.anim = Object.assign({}, defaults, cur);
        return state.settings.anim;
    }

    function bindAnimateInputs() {
        if (!dom.animTab) return;

        dom.animTargetBtns.forEach(function (btn) {
            btn.addEventListener('click', function () {
                getAnimSettings().target = btn.getAttribute('data-target');
                saveCurrentSettings();
                syncAnimateToUi();
                refreshAnimTargetInfo();
            });
        });
        dom.animRefreshBtn.addEventListener('click', function () {
            refreshAnimTargetInfo();
            loadPreviewFromSelection(false);
        });

        ANIM_FIELDS.forEach(function (f) {
            var el = animEl(f[0]);
            if (!el) return;
            var evt = (f[2] === 'sel' || f[2] === 'bool') ? 'change' : 'input';
            el.addEventListener(evt, function () {
                var a = getAnimSettings();
                if (f[2] === 'bool') a[f[1]] = this.checked;
                else if (f[2] === 'int') a[f[1]] = readInt(this, f[3], f[4], f[5]);
                else if (f[2] === 'float') { var v = parseFloat(this.value); a[f[1]] = isNaN(v) ? f[3] : Math.max(f[4], Math.min(f[5], v)); }
                else a[f[1]] = this.value;
                if (f[1] !== 'replace') a.preset = "";
                saveCurrentSettings();
                syncAnimateToUi(true);
            });
        });

        renderAnimPresets();
        dom.animApplyBtn.addEventListener('click', applyTextAnimation);
        dom.animRemoveBtn.addEventListener('click', removeTextAnimation);

        // Live preview
        if (window.SE_AnimPreview && dom.animPreviewStage) {
            window.SE_AnimPreview.init(dom.animPreviewStage, dom.animPreviewText);
            window.SE_AnimPreview.onTime = function (t, L) {
                if (dom.animPreviewProgress) dom.animPreviewProgress.style.width = (100 * t / L).toFixed(1) + "%";
            };
            window.SE_AnimPreview.setSource({ text: "So today I want\nto show you this", duration: 2.6, words: null, synced: false });
            dom.animPreviewPlay.addEventListener('click', function () {
                var playing = window.SE_AnimPreview.togglePlay();
                this.textContent = playing ? "❚❚" : "▶";
            });
            dom.animPreviewUseLayer.addEventListener('click', function () { loadPreviewFromSelection(true); });
        }
    }

    function renderAnimPresets() {
        var grid = dom.animPresetGrid;
        if (!grid) return;
        var presets = window.SE_PresetsManager.ANIM_PRESETS || {};
        grid.innerHTML = "";
        Object.keys(presets).forEach(function (key) {
            var p = presets[key];
            var btn = document.createElement('button');
            btn.type = "button";
            btn.className = "preset-btn";
            btn.setAttribute('data-anim-preset', key);
            btn.innerHTML = "";
            btn.appendChild(document.createTextNode(p.name));
            var sub = document.createElement('span');
            sub.textContent = p.sub || "";
            btn.appendChild(sub);
            btn.addEventListener('click', function () {
                var a = getAnimSettings();
                Object.assign(a, p.values, { preset: key });
                saveCurrentSettings();
                syncAnimateToUi();
                showToast(p.name + " loaded - click Apply Animation.", "info");
            });
            // Hover = try the look in the preview without changing settings
            btn.addEventListener('mouseenter', function () {
                if (window.SE_AnimPreview) window.SE_AnimPreview.setConfig(Object.assign({}, getAnimSettings(), p.values));
            });
            btn.addEventListener('mouseleave', function () {
                if (window.SE_AnimPreview) window.SE_AnimPreview.setConfig(getAnimSettings());
            });
            grid.appendChild(btn);
        });
    }

    function syncAnimateToUi(fromInput) {
        if (!dom.animTab) return;
        var a = getAnimSettings();
        dom.animTargetBtns.forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-target') === a.target);
        });
        if (!fromInput) {
            ANIM_FIELDS.forEach(function (f) {
                var el = animEl(f[0]);
                if (!el) return;
                if (f[2] === 'bool') el.checked = (f[1] === 'replace') ? a.replace !== false : !!a[f[1]];
                else el.value = (a[f[1]] !== undefined) ? a[f[1]] : (f[3] !== undefined ? f[3] : el.value);
            });
        }
        ['in', 'out'].forEach(function (ph) {
            var none = a[ph + 'Style'] === 'none';
            var byAll = a[ph + 'By'] === 'all';
            ['by', 'easing', 'frames'].forEach(function (k) { var el = animEl(ph + '-' + k); if (el) el.disabled = none; });
            var ord = animEl(ph + '-order'), ov = animEl(ph + '-overlap');
            if (ord) ord.disabled = none || byAll;
            if (ov) ov.disabled = none || byAll || a[ph + 'Style'] === 'typewriter';
            var ovv = animEl(ph + '-overlap-val');
            if (ovv) ovv.textContent = (a[ph + 'Overlap'] || 0) + "%";
        });
        var loopNone = a.loopStyle === 'none';
        ['loop-by', 'loop-intensity', 'loop-speed'].forEach(function (k) { var el = animEl(k); if (el) el.disabled = loopNone; });

        var m = a.syncMode;
        dom.animSyncColorGroup.style.display = (m === 'highlight' || m === 'highlight_pop' || m === 'karaoke') ? 'block' : 'none';
        dom.animSyncPopGroup.style.display = (m === 'pop' || m === 'highlight_pop') ? 'block' : 'none';
        dom.animRevealGroup.style.display = (m === 'reveal') ? 'block' : 'none';
        if (dom.animEmphControls) dom.animEmphControls.style.display = a.emphEnabled ? 'block' : 'none';

        // Summaries
        var label = function (id, val) {
            var el = animEl(id);
            if (!el) return val;
            for (var i = 0; i < el.options.length; i++) if (el.options[i].value === val) return el.options[i].textContent;
            return val;
        };
        var set = function (id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; };
        set('anim-in-summary', a.inStyle === 'none' ? 'None' : label('in-style', a.inStyle) + ' · ' + label('in-by', a.inBy) + ' · ' + label('in-easing', a.inEasing));
        set('anim-out-summary', a.outStyle === 'none' ? 'None' : label('out-style', a.outStyle) + ' · ' + label('out-by', a.outBy));
        set('anim-loop-summary', loopNone ? 'None' : label('loop-style', a.loopStyle));
        set('anim-sync-summary', m === 'none' ? 'Off' : label('sync-mode', m).replace(/ \(.*\)/, ''));
        set('anim-emph-summary', a.emphEnabled ? 'On' : 'Off');
        set('anim-options-summary', a.distance + ' px');

        updateAnimPresetButtons();
        if (window.SE_AnimPreview) {
            window.SE_AnimPreview.fps = (state.compInfo && state.compInfo.frameRate) || 30;
            window.SE_AnimPreview.setStyle(state.settings.styleSource === "custom" ? state.settings.style : null);
            window.SE_AnimPreview.setConfig(a);
        }
    }

    function updateAnimPresetButtons() {
        if (!dom.animPresetGrid) return;
        var key = getAnimSettings().preset || "";
        var btns = dom.animPresetGrid.querySelectorAll('.preset-btn');
        for (var i = 0; i < btns.length; i++) {
            btns[i].classList.toggle('active', btns[i].getAttribute('data-anim-preset') === key);
        }
    }

    // Preview the selected text layer (its text, length and saved word timing)
    function loadPreviewFromSelection(announce) {
        if (!csInterface || !window.SE_AnimPreview) return;
        csInterface.evalScript("SE_getPreviewSource()", function (res) {
            var d = null;
            try { d = JSON.parse(res); } catch (e) {}
            if (d && d.success && d.text) {
                window.SE_AnimPreview.setSource({ text: d.text, duration: d.duration, words: d.words, synced: d.synced });
                if (dom.animPreviewSource) dom.animPreviewSource.textContent = (d.name || "Layer") + " · " + d.duration.toFixed(1) + "s" + (d.synced ? " · speech timing" : "");
            } else if (announce) {
                showToast("Select a text layer to preview it.", "info");
            }
        });
    }

    function refreshAnimTargetInfo() {
        if (!dom.animTargetInfo) return;
        if (!csInterface) {
            dom.animTargetInfo.textContent = "Standalone mode - open the panel inside After Effects.";
            return;
        }
        csInterface.evalScript("SE_getAnimTargetInfo()", function (res) {
            try {
                var d = JSON.parse(res);
                if (!d.success) {
                    dom.animTargetInfo.textContent = d.error || "No active composition.";
                    return;
                }
                var a = getAnimSettings();
                var txt;
                if (a.target === "all_se") {
                    txt = d.seCaptions + " SE caption layer" + (d.seCaptions === 1 ? "" : "s") + " in " + d.compName + ".";
                } else {
                    txt = d.selectedText + " text layer" + (d.selectedText === 1 ? "" : "s") + " selected";
                    if (d.selectedOther) txt += " (" + d.selectedOther + " non-text ignored)";
                    txt += ".";
                }
                dom.animTargetInfo.textContent = txt;
            } catch (e) {
                dom.animTargetInfo.textContent = "Could not read the composition.";
            }
        });
    }

    function buildAnimPayload() {
        var a = getAnimSettings();
        var pct = function (v) { return Math.max(0, Math.min(0.95, (Number(v) || 0) / 100)); };
        return {
            target: a.target,
            replace: a.replace !== false,
            "in": { style: a.inStyle, by: a.inBy, frames: a.inFrames, easing: a.inEasing, order: a.inOrder, overlap: pct(a.inOverlap) },
            out: { style: a.outStyle, by: a.outBy, frames: a.outFrames, easing: a.outEasing, order: a.outOrder, overlap: pct(a.outOverlap) },
            loop: { style: a.loopStyle, by: a.loopBy, intensity: a.loopIntensity, speed: a.loopSpeed },
            sync: { mode: a.syncMode, color: a.syncColor, popScale: a.syncPop, revealStyle: a.revealStyle },
            emphasis: { enabled: !!a.emphEnabled, words: a.emphWords || "", numbers: a.emphNumbers !== false, color: a.emphColor, scale: a.emphScale },
            distance: a.distance
        };
    }

    function evalJsonScript(fnName, payload, callback) {
        var json = JSON.stringify(payload).replace(/\\/g, '\\\\').replace(/'/g, "\\'")
            .replace(new RegExp(String.fromCharCode(0x2028), 'g'), ' ').replace(new RegExp(String.fromCharCode(0x2029), 'g'), ' ');
        csInterface.evalScript(fnName + "('" + json + "')", function (res) {
            var obj = null;
            try { obj = JSON.parse(res); } catch (e) { obj = { success: false, error: "After Effects returned: " + res }; }
            callback(obj);
        });
    }

    function applyTextAnimation() {
        var p = buildAnimPayload();
        if (p["in"].style === "none" && p.out.style === "none" && p.loop.style === "none" && p.sync.mode === "none" && !p.emphasis.enabled) {
            showToast("Choose an In, Out, Loop, Sync or Emphasis animation first.", "error");
            return;
        }
        if (!csInterface) {
            showToast("Open the panel inside After Effects to apply animations.", "error");
            return;
        }
        dom.animApplyBtn.disabled = true;
        dom.animApplyBtn.textContent = (p.target === "all_se") ? "APPLYING TO ALL CAPTIONS..." : "APPLYING...";
        afterPaint(function () { evalJsonScript("SE_applyTextAnimation", p, function (r) {
            dom.animApplyBtn.disabled = false;
            dom.animApplyBtn.textContent = "APPLY ANIMATION";
            if (r.success) {
                var msg = "Animated " + r.count + " text layer" + (r.count === 1 ? "" : "s") + ".";
                if (r.skipped) msg += " " + r.skipped + " skipped (locked).";
                if (r.evenTimed && p.sync.mode !== "none") msg += " " + r.evenTimed + " without speech timing were timed evenly.";
                if (p.emphasis.enabled && !r.emphasized) msg += " No emphasis words matched.";
                showToast(msg, "success");
                tidyAnimatedLayers(p.target, 2);
            } else {
                showToast(r.error || "Animation failed.", "error");
            }
            refreshAnimTargetInfo();
        }); });
    }

    // AE twirls open every layer that gets new animators; fold them shut again once
    // AE has redrawn the timeline (a single layer stays open so its animators are visible).
    function tidyAnimatedLayers(target, minLayers) {
        if (!csInterface) return;
        setTimeout(function () {
            evalJsonScript("SE_tidyAnimTargets", { target: target, min: minLayers }, function () {});
        }, 350);
    }

    function removeTextAnimation() {
        if (!csInterface) {
            showToast("Open the panel inside After Effects to remove animations.", "error");
            return;
        }
        var rmBtn = dom.animRemoveBtn || document.getElementById('anim-remove-btn');
        if (rmBtn) { rmBtn.disabled = true; }
        afterPaint(function () { evalJsonScript("SE_removeTextAnimation", { target: getAnimSettings().target }, function (r) {
            if (rmBtn) { rmBtn.disabled = false; }
            if (r.success) {
                if (r.animators > 0) {
                    tidyAnimatedLayers(getAnimSettings().target, 1);
                    showToast("Removed " + r.animators + " SE animator" + (r.animators === 1 ? "" : "s") + " from " + r.count + " layer" + (r.count === 1 ? "" : "s") + ".", "success");
                } else {
                    showToast("No SE animations found on those layers.", "info");
                }
            } else {
                showToast(r.error || "Remove failed.", "error");
            }
        }); });
    }

    // ------------------------------------------------------------------
    // Auto emoji
    // ------------------------------------------------------------------
    var EMOJI_SIZES = { s: 1.2, m: 1.6, l: 2.2, xl: 3.0 };
    var EMOJI_SAMPLES = ['🔥', '💰', '🚀', '😂', '❤️', '💡', '🎯', '🤯', '💪', '✅'];

    function getEmojiSettings() {
        var defaults = (window.SE_PresetsManager && window.SE_PresetsManager.DEFAULT_SETTINGS.emoji) || {};
        if (!state.settings) return Object.assign({}, defaults);     // settings not loaded yet
        state.settings.emoji = Object.assign({}, defaults, state.settings.emoji || {});
        return state.settings.emoji;
    }

    function setSegActive(selector, value) {
        var btns = document.querySelectorAll(selector);
        for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-value') === value);
    }

    function syncEmojiToUi() {
        var es = getEmojiSettings();
        var byId = function (id) { return document.getElementById(id); };
        if (!byId('tab-emoji')) return;
        byId('emoji-auto').checked = !!es.auto;
        byId('emoji-sync').checked = es.sync !== false;
        byId('emoji-float').checked = !!es["float"];
        byId('emoji-anim').value = es.anim || "pop";
        if (document.activeElement !== byId('emoji-custom')) byId('emoji-custom').value = es.custom || "";
        setSegActive('.emoji-amount-btn', es.amount);
        setSegActive('.emoji-size-btn', es.size);
        setSegActive('.emoji-pos-btn', es.position);
    }

    function bindEmojiTab() {
        var byId = function (id) { return document.getElementById(id); };
        if (!byId('tab-emoji')) return;
        var save = function () { saveCurrentSettings(); syncEmojiToUi(); };
        var seg = function (selector, key) {
            var btns = document.querySelectorAll(selector);
            for (var i = 0; i < btns.length; i++) {
                btns[i].addEventListener('click', function () {
                    getEmojiSettings()[key] = this.getAttribute('data-value');
                    save();
                });
            }
        };
        seg('.emoji-amount-btn', 'amount');
        seg('.emoji-size-btn', 'size');
        seg('.emoji-pos-btn', 'position');
        byId('emoji-auto').addEventListener('change', function () { getEmojiSettings().auto = this.checked; save(); });
        byId('emoji-sync').addEventListener('change', function () { getEmojiSettings().sync = this.checked; save(); });
        byId('emoji-float').addEventListener('change', function () { getEmojiSettings()["float"] = this.checked; save(); });
        byId('emoji-anim').addEventListener('change', function () { getEmojiSettings().anim = this.value; save(); });
        var t = null;
        byId('emoji-custom').addEventListener('input', function () {
            var v = this.value;
            clearTimeout(t);
            t = setTimeout(function () { getEmojiSettings().custom = v; saveCurrentSettings(); }, 400);
        });
        byId('emoji-apply-btn').addEventListener('click', function () { runEmojiPass(null); });
        byId('emoji-remove-btn').addEventListener('click', removeEmojis);
    }

    function refreshEmojiTab() {
        syncEmojiToUi();
        var A = window.SE_Emoji && window.SE_Emoji.Assets;
        var badge = document.getElementById('emoji-style-badge');
        var note = document.getElementById('emoji-style-note');
        var strip = document.getElementById('emoji-preview-strip');
        if (!A) return;
        var apple = A.style() === 'apple';
        if (badge) badge.textContent = apple ? 'APPLE' : 'FLUENT 3D';
        if (note) note.textContent = apple
            ? 'Real Apple emoji, drawn by macOS on this Mac when you add them. Nothing of Apple\'s is shipped with the extension.'
            : 'Microsoft Fluent 3D emoji (MIT licence, free for commercial use). Rare ones are downloaded once and cached.';
        if (strip) {
            strip.innerHTML = EMOJI_SAMPLES.map(function (g) { return '<span class="emoji-strip-cell">' + A.previewHtml(g, 30) + '</span>'; }).join('');
        }
        if (csInterface) {
            csInterface.evalScript("SE_getAnimTargetInfo()", function (res) {
                var info = document.getElementById('emoji-target-info');
                try {
                    var r = JSON.parse(res);
                    if (info && r.success) {
                        info.textContent = r.seCaptions
                            ? r.seCaptions + ' SE caption layers in ' + r.compName + '. Adding replaces emojis added before. Cmd/Ctrl+Z undoes it.'
                            : 'No SE captions in ' + r.compName + ' yet - generate or import captions first.';
                    }
                } catch (e) {}
            });
        }
    }

    // Emoji choices for the review list (the user can change them there)
    function preselectEmojis(caps, fps) {
        var es = getEmojiSettings();
        var list = caps.map(function (c) {
            return {
                start: (c.start != null) ? c.start : (c.startFrame / fps),
                words: (c.words || []).map(function (w) {
                    return { word: w.word, start: (w.start != null) ? w.start : ((w.startFrame || 0) / fps) };
                })
            };
        });
        var picks = window.SE_Emoji.pick(list, { amount: es.amount, custom: es.custom, sync: es.sync });
        for (var i = 0; i < caps.length; i++) {
            caps[i].emoji = picks[i] ? { glyph: picks[i].glyph, wordIndex: picks[i].wordIndex } : null;
            caps[i]._emojiChosen = true;
        }
    }

    function setEmojiBusy(busy, label) {
        var btn = document.getElementById('emoji-apply-btn');
        var rm = document.getElementById('emoji-remove-btn');
        if (btn) { btn.disabled = busy; btn.textContent = busy ? (label || "ADDING EMOJIS...") : "ADD EMOJIS TO CAPTIONS"; }
        if (rm) rm.disabled = busy;
    }

    /**
     * Add emojis to the SE caption layers of the active comp.
     * chosenCaps: captions from the review list (same order as the layers), or null to pick automatically.
     */
    function runEmojiPass(chosenCaps) {
        if (!csInterface || !window.SE_Emoji) {
            showToast("Open the panel inside After Effects to add emojis.", "error");
            return;
        }
        var es = getEmojiSettings();
        var E = window.SE_Emoji;
        setEmojiBusy(true, "FINDING EMOJIS...");
        csInterface.evalScript("SE_getCaptionsForEmoji()", function (res) {
            var r = null;
            try { r = JSON.parse(res); } catch (e) {}
            if (!r || !r.success) { setEmojiBusy(false); showToast((r && r.error) || "Could not read the captions.", "error"); return; }
            var layers = r.captions || [];
            if (!layers.length) { setEmojiBusy(false); showToast("No SE captions in this comp yet - generate or import captions first.", "error"); return; }

            var picks;
            if (chosenCaps && chosenCaps.length === layers.length) {
                picks = layers.map(function (L, i) {
                    var e = chosenCaps[i].emoji;
                    if (!e || !e.glyph) return null;
                    var w = L.words[Math.max(0, Math.min(L.words.length - 1, e.wordIndex || 0))];
                    return { glyph: e.glyph, time: (es.sync !== false && w) ? w.start : L.start };
                });
            } else {
                picks = E.pick(layers, { amount: es.amount, custom: es.custom, sync: es.sync });
            }
            var glyphs = picks.filter(Boolean).map(function (p) { return p.glyph; });
            if (!glyphs.length) {
                setEmojiBusy(false);
                showToast("No words matched an emoji. Try LOTS, or add your own keywords.", "info");
                return;
            }

            E.Assets.ensure(glyphs, function (n, total) {
                setEmojiBusy(true, "PREPARING EMOJIS " + n + "/" + total);
            }).then(function (got) {
                var items = [];
                picks.forEach(function (p, i) {
                    if (!p || !got.files[p.glyph]) return;
                    items.push({ index: layers[i].index, name: layers[i].name, file: got.files[p.glyph], time: p.time, label: E.nameOf(p.glyph) });
                });
                if (!items.length) {
                    setEmojiBusy(false);
                    showToast("The emoji images could not be prepared. Check the internet connection for rare emojis.", "error");
                    return;
                }
                setEmojiBusy(true, "ADDING " + items.length + " EMOJIS...");
                afterPaint(function () {
                    evalJsonScript("SE_addEmojiLayers", {
                        items: items,
                        size: EMOJI_SIZES[es.size] || 1.6,
                        position: es.position || "above",
                        anim: es.anim || "pop",
                        "float": !!es["float"],
                        replace: true
                    }, function (r2) {
                        setEmojiBusy(false);
                        if (r2.success) {
                            var msg = "Added " + r2.count + " emoji" + (r2.count === 1 ? "" : "s") + ".";
                            if (got.failed.length) msg += " " + got.failed.length + " could not be loaded.";
                            showToast(msg, "success");
                            setTimeout(function () { evalJsonScript("SE_tidyEmojiLayers", {}, function () {}); }, 350);
                        } else {
                            showToast(r2.error || "Adding emojis failed.", "error");
                        }
                        if (state.activeTab === "emoji") refreshEmojiTab();
                    });
                });
            }, function (err) {
                setEmojiBusy(false);
                showToast("Emoji images failed: " + (err && err.message ? err.message : err), "error");
            });
        });
    }

    function removeEmojis() {
        if (!csInterface) return;
        afterPaint(function () {
            csInterface.evalScript("SE_removeEmojiLayers()", function (res) {
                try {
                    var r = JSON.parse(res);
                    if (r.success) showToast(r.count ? "Removed " + r.count + " emoji layer" + (r.count === 1 ? "" : "s") + "." : "No SE emojis in this comp.", r.count ? "success" : "info");
                    else showToast(r.error || "Remove failed.", "error");
                } catch (e) { showToast("Remove failed.", "error"); }
            });
        });
    }

    function applyTimingPreset(key) {
        var presets = window.SE_PresetsManager.TIMING_PRESETS || {};
        var preset = presets[key];
        if (!preset) return;
        Object.assign(state.settings, preset.values);
        state.settings.timingPreset = key;
        saveCurrentSettings();
        syncSettingsToUi();
        updateLayoutPreview();
        updateCardSummaries();
        showToast("Preset applied: " + preset.name, "success");
    }

    function updatePresetButtons() {
        if (!dom.presetGrid) return;
        var btns = dom.presetGrid.querySelectorAll('.preset-btn');
        for (var i = 0; i < btns.length; i++) {
            var on = btns[i].getAttribute('data-preset') === state.settings.timingPreset;
            if (on) btns[i].classList.add('active'); else btns[i].classList.remove('active');
        }
    }

    function bindStyleExtras() {
        if (dom.scaleCompToggle) {
            dom.scaleCompToggle.addEventListener('change', function () {
                state.settings.style.scaleWithComp = this.checked;
                saveCurrentSettings();
            });
        }
        if (dom.shadowToggle) {
            dom.shadowToggle.addEventListener('change', function () {
                state.settings.style.dropShadow = this.checked;
                dom.shadowControls.style.display = this.checked ? "block" : "none";
                saveCurrentSettings();
            });
            dom.shadowColor.addEventListener('input', function () {
                state.settings.style.shadowColor = this.value;
                saveCurrentSettings();
            });
            [[dom.shadowOpacity, 'shadowOpacity', '%'], [dom.shadowDistance, 'shadowDistance', 'px'], [dom.shadowSoftness, 'shadowSoftness', 'px']].forEach(function (f) {
                f[0].addEventListener('input', function () {
                    state.settings.style[f[1]] = parseInt(this.value, 10);
                    var lbl = document.getElementById(this.id + '-val');
                    if (lbl) lbl.textContent = this.value + f[2];
                    saveCurrentSettings();
                });
            });
        }
        if (dom.syncOffsetInput) {
            dom.syncOffsetInput.addEventListener('input', function () {
                state.settings.syncOffsetFrames = readInt(this, 0, -60, 60);
                saveCurrentSettings();
            });
        }
        if (dom.layerNamingSelect) {
            dom.layerNamingSelect.addEventListener('change', function () {
                state.settings.layerNaming = this.value;
                saveCurrentSettings();
            });
        }
        renderQuickStyles();
    }

    // One-click style chips rendered from the style presets
    function renderQuickStyles() {
        if (!dom.styleQuickGrid || !window.SE_PresetsManager) return;
        var presets = window.SE_PresetsManager.PRESETS || {};
        dom.styleQuickGrid.innerHTML = "";
        Object.keys(presets).forEach(function (key) {
            var p = Object.assign({}, window.SE_PresetsManager.DEFAULT_STYLE, presets[key]);
            var btn = document.createElement('button');
            btn.type = "button";
            btn.className = "style-chip preset-chip";
            btn.setAttribute('data-preset', key);
            var sw = document.createElement('span');
            sw.className = "style-chip-swatch";
            sw.textContent = "Aa";
            sw.style.color = p.fillColor || "#FFFFFF";
            if (p.applyStroke !== false && p.strokeWidth) {
                sw.style.webkitTextStroke = Math.min(2, Math.max(1, p.strokeWidth / 4)) + "px " + (p.strokeColor || "#000");
            }
            sw.style.background = p.bgBox ? (p.bgColor || "#000") : "transparent";
            if (p.fontFamily) sw.style.fontFamily = "'" + p.fontFamily + "', sans-serif";
            var nm = document.createElement('span');
            nm.className = "style-chip-name";
            nm.textContent = p.name || key;
            btn.appendChild(sw);
            btn.appendChild(nm);
            btn.addEventListener('click', function () { applyPreset(key); });
            dom.styleQuickGrid.appendChild(btn);
        });
        dom.presetChips = document.querySelectorAll('.preset-chip');
        if (state.settings) {
            dom.presetChips.forEach(function (c) { c.classList.toggle('active', c.getAttribute('data-preset') === state.settings.activePreset); });
        }
    }

    // ==========================================
    // GENERATE TAB HELPERS
    // ==========================================

    var MODEL_NOTES = {
        "tiny": "fastest, rough", "base": "fast", "small": "bundled · good balance", "medium": "more accurate, slow",
        "large.v1": "very accurate, slowest", "large.v2": "very accurate, slowest", "large.v3": "most accurate, slowest",
        "large.v3.turbo": "most accurate for its speed - best for Bangla"
    };

    function renderModelOptions() {
        if (!dom.modelSelect || !window.SE_Bridge || !window.SE_Bridge.listModels) return;
        if (state.settings.modelFile) window.SE_Bridge.setPreferredModel(state.settings.modelFile);
        var models = [];
        try { models = window.SE_Bridge.listModels(); } catch (e) {}
        dom.modelSelect.innerHTML = "";
        if (!models.length) {
            var none = document.createElement('option');
            none.value = "";
            none.textContent = "ggml-small.bin (not found - see About tab)";
            dom.modelSelect.appendChild(none);
            return;
        }
        var current = state.settings.modelFile || "ggml-small.bin";
        var found = false;
        models.forEach(function (m) {
            var opt = document.createElement('option');
            opt.value = m.file;
            var base = (m.preset || m.file.replace(/^ggml-|\.bin$/g, ""));
            var note = MODEL_NOTES[m.preset.replace(/\.en$/, "")] || "";
            opt.textContent = base + (/\.en$/.test(m.preset) ? " (English only)" : "") + " · " + m.sizeMb + " MB" + (note ? " · " + note : "");
            if (m.file === current) { opt.selected = true; found = true; }
            dom.modelSelect.appendChild(opt);
        });
        if (!found) {
            dom.modelSelect.selectedIndex = 0;
            state.settings.modelFile = dom.modelSelect.value;
            window.SE_Bridge.setPreferredModel(state.settings.modelFile);
        }
        if (dom.modelHint) {
            dom.modelHint.textContent = models.length > 1
                ? "Bigger models are more accurate (especially for Bangla and accents) but slower."
                : "For better accuracy, add ggml-large-v3-turbo-q5_0.bin (whisper.cpp models on huggingface.co/ggerganov) next to ggml-small.bin and it appears here.";
        }
    }

    // ---- Transcript memory: lets Rebuild work after the panel or AE restarts ----
    function transcriptStorePath(compInfo) {
        try {
            var path = require('path');
            var dir = path.join(window.SE_Bridge.getPaths().outputDir, "transcripts");
            var name = (compInfo.name || "comp").replace(/[^\w\-]+/g, "_").slice(0, 60) + "_" + compInfo.id + ".json";
            return { dir: dir, file: path.join(dir, name) };
        } catch (e) { return null; }
    }

    function saveTranscriptForComp(transcript) {
        if (!state.compInfo || !transcript || typeof require === 'undefined') return;
        var loc = transcriptStorePath(state.compInfo);
        if (!loc) return;
        try {
            var fs = require('fs');
            if (!fs.existsSync(loc.dir)) fs.mkdirSync(loc.dir, { recursive: true });
            fs.writeFileSync(loc.file, JSON.stringify({ savedAt: Date.now(), comp: state.compInfo.name, transcript: transcript }), 'utf8');
            // keep the 40 most recent
            var files = fs.readdirSync(loc.dir).map(function (f) {
                var full = require('path').join(loc.dir, f);
                return { full: full, t: fs.statSync(full).mtimeMs };
            }).sort(function (a, b) { return b.t - a.t; });
            for (var i = 40; i < files.length; i++) { try { fs.unlinkSync(files[i].full); } catch (eD) {} }
        } catch (e) {}
    }

    function loadTranscriptForComp(compInfo) {
        if (!compInfo || typeof require === 'undefined') return null;
        var loc = transcriptStorePath(compInfo);
        if (!loc) return null;
        try {
            var fs = require('fs');
            if (!fs.existsSync(loc.file)) return null;
            var data = JSON.parse(fs.readFileSync(loc.file, 'utf8'));
            return data && data.transcript ? data.transcript : null;
        } catch (e) { return null; }
    }

    function syncVadAvailability() {
        if (!dom.vadToggle) return;
        var hasVad = false;
        try { hasVad = !!(window.SE_Bridge && window.SE_Bridge.getPaths().vadModelPath); } catch (e) {}
        dom.vadToggle.disabled = !hasVad;
        dom.vadToggle.checked = hasVad && !!state.settings.useVad;
        if (dom.vadHint) {
            dom.vadHint.textContent = hasVad
                ? "Skips long silences - faster on long clips with pauses."
                : "Optional: put a Silero VAD model (ggml-silero-v5.1.2.bin) next to ggml-small.bin to enable.";
        }
    }

    // Collapsible cards: click the title to fold; state is remembered
    function initCollapsibleCards() {
        var cards = document.querySelectorAll('.card[data-collapsible]');
        var saved = (state.settings && state.settings.collapsedCards) || {};
        Array.prototype.forEach.call(cards, function (card) {
            var title = card.querySelector('.card-title');
            if (!title || title.getAttribute('data-bound')) return;
            title.setAttribute('data-bound', '1');
            title.classList.add('collapsible-title');
            var chev = document.createElement('span');
            chev.className = 'chevron';
            chev.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12"><polyline points="6 9 12 15 18 9" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>';
            title.appendChild(chev);
            var defaultCollapsed = card.id === 'card-speech' || card.id === 'card-length';
            var collapsed = (saved[card.id] !== undefined) ? !!saved[card.id] : defaultCollapsed;
            card.classList.toggle('collapsed', collapsed);
            title.addEventListener('click', function (e) {
                if (e.target.closest && e.target.closest('button, input, select, label')) return;
                var now = !card.classList.contains('collapsed');
                card.classList.toggle('collapsed', now);
                state.settings.collapsedCards = state.settings.collapsedCards || {};
                state.settings.collapsedCards[card.id] = now;
                saveCurrentSettings();
            });
        });
    }

    var LANG_NAMES = { auto: "Auto language", en: "English", bn: "Bangla", es: "Spanish", fr: "French", de: "German", ar: "Arabic", hi: "Hindi", pt: "Portuguese", it: "Italian", ja: "Japanese", ko: "Korean", zh: "Chinese" };

    function updateCardSummaries() {
        var st = state.settings;
        if (!st) return;
        var set = function (id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; };
        var lang = LANG_NAMES[st.transcriptionLanguage || "auto"] || st.transcriptionLanguage;
        var q = { best: "Best", balanced: "Balanced", fast: "Fast" }[st.transcriptionQuality || "best"] || "Best";
        set('speech-summary', lang + " · " + q + (st.preciseTiming !== false ? " · precise" : "") + (st.translateToEnglish ? " · to English" : ""));
        var pos = st.textPosition || "bottom";
        set('placement-summary', (st.styleSource === "custom" ? "Custom" : "AE default") + " · " + pos);
        set('length-summary', "max " + st.maxChars + " chars · " + st.maxWords + " words");
        var lines = Number(st.maxLines) || 2;
        var cpl = Number(st.maxCharsPerLine) || 0, wpl = Number(st.maxWordsPerLine) || 0;
        set('lines-summary', lines + (lines > 1 ? " lines" : " line") + (cpl ? " · " + cpl + " chars" : "") + (wpl ? " · " + wpl + " words" : ""));
    }

    var _layoutPreviewTimer = null;
    function scheduleLayoutPreview() {
        if (_layoutPreviewTimer) clearTimeout(_layoutPreviewTimer);
        _layoutPreviewTimer = setTimeout(function () {
            updateLayoutPreview();
            updateCardSummaries();
        }, 60);
    }

    var SAMPLE_SPEECH = "So today I want to show you the three biggest mistakes people make, and honestly most of them are easy to avoid.";

    // Show how the first caption of a sample (or the last transcript) breaks into lines
    function updateLayoutPreview() {
        if (!dom.layoutPreviewText || !window.SE_SegmentationEngine || !state.settings) return;
        var transcript = state.lastNormalizedTranscript;
        if (transcript && transcript.segments && transcript.segments.length > 4) {
            transcript = { segments: transcript.segments.slice(0, 4) };
        }
        if (!transcript) {
            var t = 0;
            transcript = { segments: [{ words: SAMPLE_SPEECH.split(' ').map(function (w) {
                var o = { word: w, start: t, end: t + 0.26 }; t += 0.3; return o;
            }) }] };
        }
        var fps = (state.compInfo && state.compInfo.frameRate) || 30;
        var segSettings = Object.assign({}, state.settings, {
            minPauseSec: (Number(state.settings.minPauseFrames) || 8) / fps,
            minDurationSec: (Number(state.settings.minFrames) || 12) / fps,
            maxDurationSec: (Number(state.settings.maxFrames) || 60) / fps
        });
        var caps = [];
        try { caps = window.SE_SegmentationEngine.segment(transcript, segSettings); } catch (e) { caps = []; }
        if (!caps.length) { dom.layoutPreviewText.textContent = "-"; return; }
        var first = caps[0];
        dom.layoutPreviewText.textContent = first.text;
        var st = state.settings.style || {};
        dom.layoutPreviewText.style.textAlign = st.alignment || "center";
        dom.layoutPreviewMeta.textContent = (state.lastNormalizedTranscript ? "Your transcript" : "Sample") + " · caption 1 of " + caps.length +
            " · " + first.lineCount + (first.lineCount === 1 ? " line" : " lines");
    }

    // Import an .srt / .vtt file as caption layers
    function importSubtitleFile() {
        if (state.isProcessing) return;
        if (!checkPlanAllowsGeneration()) return;
        var filePath = null;
        try {
            if (window.cep && window.cep.fs && window.cep.fs.showOpenDialogEx) {
                var res = window.cep.fs.showOpenDialogEx(false, false, "Choose a subtitle file", "", ["srt", "vtt"]);
                if (res && res.data && res.data.length) filePath = res.data[0];
            }
        } catch (e) {}
        if (!filePath) return;

        var text = "";
        try { text = require('fs').readFileSync(filePath, 'utf8'); } catch (eRead) {
            showToast("Couldn't read the file: " + eRead.message, "error");
            return;
        }
        var cues = window.SE_Exporter.parseSubtitles(text);
        if (!cues.length) {
            showToast("No subtitles found in that file.", "error");
            return;
        }

        refreshSourceInfo(function (ok) {
            if (!ok && csInterface) { showToast("Open the composition the captions should go into.", "error"); return; }
            // A transcript with word times spread inside each cue, so Rebuild can
            // later re-split it with the layout rules
            var segments = cues.map(function (c, i) {
                var words = window.SE_Normalizer.interpolateWordsFromText(c.text.replace(/\n/g, ' '), c.start, c.end);
                return { id: i, start: c.start, end: c.end, text: c.text, words: words };
            });
            state.lastNormalizedTranscript = { language: "auto", duration: cues[cues.length - 1].end, segments: segments, source: { label: "subtitle file", kind: "srt" } };
            saveTranscriptForComp(state.lastNormalizedTranscript);
            state.lastTranscriptMediaPath = filePath;

            // Keep the file's own caption breaks: one cue = one caption
            var fps = (state.compInfo && state.compInfo.frameRate) || 30;
            var caps = window.SE_TimingEngine.quantizeCaptions(cues.map(function (c, i) {
                return { index: i + 1, text: c.text, textPlain: c.text.replace(/\n/g, ' '), start: c.start, end: c.end, words: segments[i].words };
            }), { fps: fps, minFrames: 1, maxFrames: 1e9, compDurationFrames: state.compInfo ? state.compInfo.durationFrames : Infinity });

            var go = function (opts) {
                state.isProcessing = true;
                setGenerationUiState(true);
                state.lastGeneratedCaptions = caps;
                if (state.settings.reviewBeforeCreate && window.SE_Review) {
                    updateProgress("Review captions", 92, "Check the imported captions, then click Create Layers.");
                    window.SE_Review.open(caps, {
                        fps: fps,
                        layoutOpts: state.settings,
                        onJump: function (sec) { if (csInterface) csInterface.evalScript("SE_setCompTime(" + Number(sec).toFixed(4) + ")", function () {}); },
                        onConfirm: function (edited) { state.lastGeneratedCaptions = edited; createAeLayers(edited, opts, null, true); },
                        onCancel: function () { state.isProcessing = false; setGenerationUiState(false); resetProgressUi(); }
                    });
                } else {
                    createAeLayers(caps, opts, null, true);
                }
            };
            if (csInterface) {
                csInterface.evalScript("SE_detectExistingCaptions()", function (r) {
                    var d = null;
                    try { d = JSON.parse(r); } catch (e2) {}
                    if (d && d.hasCaptions) {
                        go({ replaceExisting: confirm("This comp already has SE captions.\n\nOK = replace them with the imported subtitles\nCancel = add the subtitles on top") });
                    } else {
                        go({ replaceExisting: false });
                    }
                });
            } else {
                go({ replaceExisting: false });
            }
            showToast("Imported " + cues.length + " subtitles from " + String(filePath).split(/[\\/]/).pop(), "info");
        });
    }

    var MEDIA_EXTENSIONS = ["mp4", "mov", "m4v", "mxf", "avi", "mkv", "webm", "mts", "m2ts", "wav", "mp3", "m4a", "aac", "aif", "aiff", "flac", "ogg", "wma"];

    // Native file dialog (CEP); falls back to the HTML file input outside AE
    function pickMediaFile() {
        try {
            if (window.cep && window.cep.fs && window.cep.fs.showOpenDialogEx) {
                var res = window.cep.fs.showOpenDialogEx(false, false, "Choose a video or audio file", "", MEDIA_EXTENSIONS);
                if (res && res.data && res.data.length) {
                    var p = res.data[0];
                    state.selectedFilePath = p;
                    state.importedFilePath = p;
                    state.sourceMode = "import";
                    dom.sourceSelector.value = "import";
                    var name = String(p).split(/[\\/]/).pop();
                    dom.importedFileName.textContent = name;
                    refreshSourceInfo();
                    showToast("Media file selected: " + name, "info");
                } else if (!state.importedFilePath) {
                    state.sourceMode = "comp";
                    dom.sourceSelector.value = "comp";
                    refreshSourceInfo();
                }
                return;
            }
        } catch (e) {}
        dom.fileImportInput.click();
    }

    // Native save dialog; returns a full path or "" when cancelled / unavailable
    function askSavePath(defaultName, ext) {
        try {
            if (window.cep && window.cep.fs && window.cep.fs.showSaveDialogEx) {
                var initial = state.settings.lastExportDir || "";
                var res = window.cep.fs.showSaveDialogEx("Export transcript", initial, [ext], defaultName);
                if (res && res.data) {
                    var p = String(res.data);
                    if (!new RegExp("\\." + ext + "$", "i").test(p)) p += "." + ext;
                    return p;
                }
                return null; // cancelled
            }
        } catch (e) {}
        return "";
    }

    function openExternalUrl(url) {
        try {
            if (window.cep && window.cep.util && window.cep.util.openURLInDefaultBrowser) {
                window.cep.util.openURLInDefaultBrowser(url);
                return;
            }
        } catch (e) {}
        window.open(url, '_blank');
    }

    function saveCurrentSettings() {
        window.SE_PresetsManager.saveSettings(state.settings);
    }

    // ==========================================
    // After Effects Dynamic Font Ecosystem
    // ==========================================

    function fetchAeFonts(callback) {
        if (!csInterface) {
            // Standalone test mode fallback
            if (state.fontCatalog.length === 0) {
                state.fontCatalog = [
                    { family: "Arial", styles: [ { style: "Regular", ps: "ArialMT" }, { style: "Bold", ps: "Arial-BoldMT" } ] },
                    { family: "Helvetica Neue", styles: [ { style: "Regular", ps: "HelveticaNeue" }, { style: "Bold", ps: "HelveticaNeue-Bold" } ] },
                    { family: "Montserrat", styles: [ { style: "Regular", ps: "Montserrat-Regular" }, { style: "Bold", ps: "Montserrat-Bold" } ] }
                ];
            }
            if (callback) callback(state.fontCatalog.length);
            return;
        }

        csInterface.evalScript("SE_getAvailableFonts()", function (res) {
            try {
                var data = JSON.parse(res);
                if (data.success && data.fonts && data.fonts.length > 0) {
                    processAeFonts(data.fonts);
                    if (state.currentFontFamily) {
                        populateFontStylesForFamily(state.currentFontFamily, state.currentFontStyle);
                    }
                    if (callback) callback(data.fonts.length);
                } else {
                    if (callback) callback(0);
                }
            } catch (e) {
                if (callback) callback(0);
            }
        });
    }

    function refreshAeFontsUserTriggered() {
        if (!dom.refreshFontsBtn) return;
        dom.refreshFontsBtn.disabled = true;
        var originalHtml = dom.refreshFontsBtn.innerHTML;
        dom.refreshFontsBtn.textContent = "Loading...";

        fetchAeFonts(function (count) {
            dom.refreshFontsBtn.disabled = false;
            dom.refreshFontsBtn.innerHTML = originalHtml;
            if (count > 0) {
                showToast("Loaded " + count + " fonts from After Effects.", "success");
            } else {
                showToast("Queried After Effects fonts.", "info");
            }
        });
    }

    function processAeFonts(rawFonts) {
        var familyMap = {};

        for (var i = 0; i < rawFonts.length; i++) {
            var f = rawFonts[i];
            var fam = (f.family || "").trim();
            if (!fam) continue;
            var famKey = fam.toLowerCase();
            var styleName = (f.style || "Regular").trim();
            var ps = (f.postScriptName || fam).trim();

            if (!familyMap[famKey]) {
                familyMap[famKey] = {
                    family: fam,
                    styles: []
                };
            }

            var hasStyle = familyMap[famKey].styles.some(function (s) {
                return s.style.toLowerCase() === styleName.toLowerCase();
            });

            if (!hasStyle) {
                familyMap[famKey].styles.push({
                    style: styleName,
                    ps: ps
                });
            }
        }

        var catalog = [];
        for (var k in familyMap) {
            if (familyMap.hasOwnProperty(k)) {
                catalog.push(familyMap[k]);
            }
        }

        catalog.sort(function (a, b) {
            return a.family.localeCompare(b.family);
        });

        state.fontCatalog = catalog;
    }

    function filterFontFamilies(query) {
        var q = (query || "").toLowerCase().trim();
        var matches = [];
        for (var i = 0; i < state.fontCatalog.length; i++) {
            var item = state.fontCatalog[i];
            if (!q || item.family.toLowerCase().indexOf(q) !== -1) {
                matches.push(item);
                if (matches.length >= 80) break;
            }
        }
        renderFontDropdown(matches);
    }

    function renderFontDropdown(list) {
        if (!dom.fontFamilyDropdown) return;
        dom.fontFamilyDropdown.innerHTML = "";
        if (list.length === 0) {
            var empty = document.createElement('div');
            empty.className = "font-dropdown-item";
            empty.style.color = "var(--text-muted)";
            empty.style.cursor = "default";
            empty.textContent = "No matching fonts found in After Effects";
            dom.fontFamilyDropdown.appendChild(empty);
            dom.fontFamilyDropdown.style.display = "block";
            return;
        }

        list.forEach(function (item) {
            var div = document.createElement('div');
            div.className = "font-dropdown-item";
            if (item.family.toLowerCase() === (state.currentFontFamily || "").toLowerCase()) {
                div.classList.add('selected');
            }
            var famSpan = document.createElement('span');
            famSpan.className = "font-item-family";
            famSpan.textContent = item.family;
            var cntSpan = document.createElement('span');
            cntSpan.className = "font-item-count";
            cntSpan.textContent = item.styles.length + " style" + (item.styles.length > 1 ? "s" : "");

            div.appendChild(famSpan);
            div.appendChild(cntSpan);

            div.addEventListener('mousedown', function (e) {
                e.preventDefault();
                selectFontFamily(item.family);
                dom.fontFamilyDropdown.style.display = "none";
            });

            dom.fontFamilyDropdown.appendChild(div);
        });

        dom.fontFamilyDropdown.style.display = "block";
    }

    function selectFontFamily(familyName) {
        state.currentFontFamily = familyName;
        if (dom.fontFamilySearch) dom.fontFamilySearch.value = familyName;
        state.settings.style.fontFamily = familyName;
        populateFontStylesForFamily(familyName, state.currentFontStyle);
    }

    function populateFontStylesForFamily(familyName, preferredStyle) {
        var famObj = state.fontCatalog.find(function (f) {
            return f.family.toLowerCase() === (familyName || "").toLowerCase();
        });

        if (dom.fontStyleSelect) {
            dom.fontStyleSelect.innerHTML = "";
            var styles = (famObj && famObj.styles && famObj.styles.length > 0) ? famObj.styles : [
                { style: "Regular", ps: familyName }
            ];

            styles.forEach(function (s) {
                var opt = document.createElement('option');
                opt.value = s.style;
                opt.textContent = s.style;
                opt.setAttribute('data-ps', s.ps || familyName);
                dom.fontStyleSelect.appendChild(opt);
            });

            var targetOpt = null;
            if (preferredStyle) {
                targetOpt = Array.from(dom.fontStyleSelect.options).find(function (o) {
                    return o.value.toLowerCase() === preferredStyle.toLowerCase();
                });
            }
            if (!targetOpt && dom.fontStyleSelect.options.length > 0) {
                targetOpt = dom.fontStyleSelect.options[0];
            }

            if (targetOpt) {
                targetOpt.selected = true;
                state.currentFontStyle = targetOpt.value;
            }

            resolveSelectedFontPostscript();
        }
    }

    function resolveSelectedFontPostscript() {
        if (!dom.fontStyleSelect) return;
        var selOpt = dom.fontStyleSelect.selectedOptions[0];
        var psName = selOpt ? selOpt.getAttribute('data-ps') : "";
        if (!psName) {
            var famObj = state.fontCatalog.find(function (f) {
                return f.family.toLowerCase() === (state.currentFontFamily || "").toLowerCase();
            });
            if (famObj && famObj.styles.length > 0) {
                var match = famObj.styles.find(function (s) {
                    return s.style === dom.fontStyleSelect.value;
                });
                psName = match ? match.ps : famObj.styles[0].ps;
            } else {
                psName = (state.currentFontFamily || "") + (dom.fontStyleSelect.value ? "-" + dom.fontStyleSelect.value : "");
            }
        }

        state.settings.style.font = psName;
        state.settings.style.fontStyle = dom.fontStyleSelect.value;
        if (dom.fontPostscriptBadge) dom.fontPostscriptBadge.textContent = psName || "--";
        if (dom.fontInput) dom.fontInput.value = psName;
        saveCurrentSettings();
    }

    function setStyleSource(source) {
        if (source !== "custom") source = "ae_default";
        state.settings.styleSource = source;
        state.settings.style.styleSource = source;

        if (dom.styleSourceBtns) {
            dom.styleSourceBtns.forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-source') === source);
            });
        }

        if (dom.styleSourceBadge) {
            dom.styleSourceBadge.textContent = (source === "ae_default") ? "AE Default" : "Custom";
        }

        if (dom.styleModeDesc) {
            dom.styleModeDesc.textContent = (source === "ae_default") ?
                "Uses your current After Effects Character/Text defaults." :
                "Uses your custom font, size, fill, and stroke configuration.";
        }

        if (dom.styleSectionAeDefault) {
            dom.styleSectionAeDefault.style.display = (source === "ae_default") ? "block" : "none";
        }
        if (dom.styleSectionCustom) {
            dom.styleSectionCustom.style.display = (source === "custom") ? "block" : "none";
        }

        updateGenTabStyleIndicator();
        saveCurrentSettings();
    }

    function updateGenTabStyleIndicator() {
        if (!dom.genActiveStyleBadge) return;
        var src = (state.settings.styleSource === "custom") ? "custom" : "ae_default";
        if (src === "ae_default") {
            dom.genActiveStyleBadge.textContent = "AE Default";
            dom.genActiveStyleBadge.className = "badge badge-info";
            if (dom.genActiveStyleSubtext) dom.genActiveStyleSubtext.textContent = "Uses your current After Effects Character/Text defaults";
        } else {
            var fontLabel = state.settings.style.fontFamily || (state.currentFontFamily || "Custom");
            dom.genActiveStyleBadge.textContent = "Custom (" + fontLabel + ")";
            dom.genActiveStyleBadge.className = "badge badge-info";
            if (dom.genActiveStyleSubtext) dom.genActiveStyleSubtext.textContent = "Uses custom typography & color configuration";
        }
    }

    // Diagnostics tests
    function runWhisperTest() {
        if (!dom.diagTestWhisper) return;
        dom.diagTestWhisper.disabled = true;
        dom.diagTestWhisper.textContent = "Testing...";
        window.SE_Diagnostics.testWhisper().then(function (res) {
            dom.diagTestWhisper.disabled = false;
            dom.diagTestWhisper.textContent = "Test Whisper";
            showToast(res.message, res.success ? "success" : "error");
            if (dom.diagWhisper) {
                dom.diagWhisper.textContent = res.success ? ("Available (" + (res.details && res.details.version || "Ready") + ")") : (res.status || "Error");
                dom.diagWhisper.style.color = res.success ? "#34C759" : "#FF3B30";
            }
        }).catch(function (err) {
            dom.diagTestWhisper.disabled = false;
            dom.diagTestWhisper.textContent = "Test Whisper";
            showToast("Whisper test failed: " + err.message, "error");
        });
    }

    function runFfmpegTest() {
        if (!dom.diagTestFfmpeg) return;
        dom.diagTestFfmpeg.disabled = true;
        dom.diagTestFfmpeg.textContent = "Testing...";
        window.SE_Diagnostics.testFFmpeg().then(function (res) {
            dom.diagTestFfmpeg.disabled = false;
            dom.diagTestFfmpeg.textContent = "Test FFmpeg";
            showToast(res.message, res.success ? "success" : "error");
            if (dom.diagFfmpeg) {
                dom.diagFfmpeg.textContent = res.success ? ("Available (" + (res.details && res.details.version || "Ready") + ")") : (res.status || "Error");
                dom.diagFfmpeg.style.color = res.success ? "#34C759" : "#FF3B30";
            }
        }).catch(function (err) {
            dom.diagTestFfmpeg.disabled = false;
            dom.diagTestFfmpeg.textContent = "Test FFmpeg";
            showToast("FFmpeg test failed: " + err.message, "error");
        });
    }

    function runAeTest() {
        if (!dom.diagTestAe) return;
        dom.diagTestAe.disabled = true;
        dom.diagTestAe.textContent = "Testing...";
        window.SE_Diagnostics.testAEConnection().then(function (res) {
            dom.diagTestAe.disabled = false;
            dom.diagTestAe.textContent = "Test AE Connection";
            showToast(res.message, res.success ? "success" : "error");
            if (dom.diagAe) {
                dom.diagAe.textContent = res.success ? ("Connected (AE " + (res.details && res.details.version || "") + ")") : (res.status || "Error");
                dom.diagAe.style.color = res.success ? "#34C759" : "#FF3B30";
            }
        }).catch(function (err) {
            dom.diagTestAe.disabled = false;
            dom.diagTestAe.textContent = "Test AE Connection";
            showToast("AE test failed: " + err.message, "error");
        });
    }

    function showLogsModal() {
        var content = window.SE_Diagnostics.getLogFileContent();
        if (typeof window.cep !== 'undefined' && window.SE_Bridge) {
            try {
                var paths = window.SE_Bridge.getPaths();
                var fs = require('fs');
                var path = require('path');
                var logFile = path.join(paths.tempDir, "extension.log");
                if (fs.existsSync(logFile)) {
                    // Show the log file in Finder (macOS) / Explorer (Windows)
                    window.SE_Bridge.revealInFileManager(logFile);
                }
            } catch (eLog) {}
        }
        alert("--- SE Caption Generator Local Logs ---\n\n" + (content || "No logs recorded yet."));
    }

    // Export what is actually in the comp (so text/timing edits made in After Effects
    // are included); fall back to the last generated captions outside AE.
    function handleExportTranscript(format) {
        if (!csInterface) {
            exportCaptionList(format, state.lastGeneratedCaptions);
            return;
        }
        csInterface.evalScript("SE_getCaptionLayersForExport()", function (res) {
            var caps = null;
            try {
                var r = JSON.parse(res);
                if (r.success && r.captions && r.captions.length) {
                    caps = r.captions.map(function (c, i) {
                        return { index: i + 1, text: c.text, textPlain: String(c.text).replace(/\n/g, " "), start: c.start, end: c.end, duration: c.end - c.start };
                    });
                }
            } catch (e) {}
            exportCaptionList(format, caps || state.lastGeneratedCaptions);
        });
    }

    function exportCaptionList(format, captions) {
        if (!captions || captions.length === 0) {
            showToast("No captions in this comp yet - generate or import captions first.", "error");
            return;
        }

        var content = "";
        if (format === "srt") {
            content = window.SE_Exporter.toSRT(captions);
        } else if (format === "vtt") {
            content = window.SE_Exporter.toVTT(captions);
        } else if (format === "txt") {
            content = window.SE_Exporter.toTXT(captions);
        } else if (format === "json") {
            content = window.SE_Exporter.toJSON(captions, {
                language: state.detectedLanguage,
                compInfo: state.compInfo
            });
        }

        var base = ((state.compInfo && state.compInfo.name) || "captions").replace(/[\\\/:*?"<>|]+/g, "_");
        var defaultName = base + "." + format;
        var chosen = askSavePath(defaultName, format);
        if (chosen === null) return; // user cancelled the dialog

        var saveRes = window.SE_Exporter.saveFile(content, defaultName, format, chosen || null);
        if (saveRes.success) {
            try {
                if (chosen) {
                    state.settings.lastExportDir = require('path').dirname(chosen);
                    saveCurrentSettings();
                }
            } catch (eDir) {}
            showToast("Exported: " + saveRes.path, "success");
            if (window.SE_Bridge && saveRes.path && /[\\\/]/.test(saveRes.path)) {
                window.SE_Bridge.revealInFileManager(saveRes.path);
            }
        } else {
            showToast("Export failed: " + saveRes.error, "error");
        }
    }

    // Launch when DOM is ready
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

})();
