/**
 * SE Caption Generator - Local Processing Bridge
 * 
 * Provides an asynchronous process bridge between the CEP UI, FFmpeg,
 * and whisper.cpp using the bundled Node.js runtime inside Adobe CEP.
 */

(function (window) {
    'use strict';

    // Verify Node.js environment in CEP
    var isNode = (typeof require !== 'undefined' && typeof process !== 'undefined');
    var fs = isNode ? require('fs') : null;
    var path = isNode ? require('path') : null;
    var child_process = isNode ? require('child_process') : null;
    var os = isNode ? require('os') : null;

    // ---------------------------------------------------------------
    // Platform helpers (Windows + macOS)
    // ---------------------------------------------------------------
    var PLATFORM = isNode ? process.platform : 'unknown';
    var IS_WIN = PLATFORM === 'win32';
    var IS_MAC = PLATFORM === 'darwin';
    var ARCH = isNode ? process.arch : '';   // 'arm64' (Apple Silicon) or 'x64'

    // Executable names to look for, in order of preference
    var WHISPER_NAMES = IS_WIN ? ['whisper-cli.exe', 'whisper.exe'] : ['whisper-cli', 'whisper-cpp']; // not plain 'whisper' (that is usually the Python CLI)
    var FFMPEG_NAMES = IS_WIN ? ['ffmpeg.exe'] : ['ffmpeg'];

    // Engine sub-folders to search inside each candidate root, most specific first.
    //   Windows: engine/win, engine
    //   macOS:   engine/mac-arm64 (or mac-x64), engine/mac, engine
    function engineSubdirs() {
        if (IS_WIN) return ['engine/win', 'engine'];
        if (IS_MAC) return ['engine/mac-' + ARCH, 'engine/mac', 'engine'];
        return ['engine/linux', 'engine'];
    }

    // System locations used as a last resort. CEP does not inherit the
    // user's shell PATH, so absolute folders are listed here.
    function systemBinDirs() {
        if (IS_MAC) return ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin'];
        if (IS_WIN) return [];
        return ['/usr/local/bin', '/usr/bin'];
    }

    function findExecutable(dirs, names) {
        if (!fs || !path) return '';
        for (var d = 0; d < dirs.length; d++) {
            for (var n = 0; n < names.length; n++) {
                var p = path.join(dirs[d], names[n]);
                try {
                    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
                } catch (eF) {}
            }
        }
        return '';
    }

    // On macOS/Linux make sure a bundled binary can actually run:
    //  - zip extraction can drop the executable bit -> chmod 755
    //  - files downloaded from the internet carry com.apple.quarantine,
    //    and Gatekeeper silently kills them when spawned -> remove the flag
    // Runs once per binary per session.
    var _preparedBinaries = {};
    function prepareExecutable(p) {
        if (!isNode || IS_WIN || !p || _preparedBinaries[p]) return;
        _preparedBinaries[p] = true;
        try {
            fs.accessSync(p, fs.constants.X_OK);
        } catch (eX) {
            try { fs.chmodSync(p, 493); } catch (eChmod) {} // 0o755
        }
        if (IS_MAC) {
            try {
                child_process.execFileSync('/usr/bin/xattr', ['-d', 'com.apple.quarantine', p], { stdio: 'ignore' });
            } catch (eXattr) {
                // Attribute not present (normal) or not removable - ignore
            }
        }
    }

    // DTW alignment-head preset that matches the model file (ggml-small.bin -> "small")
    function dtwPresetForModel(modelPath) {
        var name = String(modelPath || '').split(/[\\/]/).pop().toLowerCase();
        var m = /ggml-(tiny|base|small|medium|large-v1|large-v2|large-v3-turbo|large-v3)(\.en)?/.exec(name);
        if (!m) return '';
        return m[1].replace(/-/g, '.') + (m[2] || '');
    }

    // Windows: whisper-cli/ffmpeg read arguments in the system code page, so characters
    // outside it (e.g. Bangla folder names) arrive as "?". Use the 8.3 short path instead.
    var NON_ASCII = /[^\x00-\x7F]/;
    var _shortPathCache = {};
    function safeArgPath(p) {
        if (!IS_WIN || !p || !NON_ASCII.test(p)) return p;
        if (_shortPathCache[p]) return _shortPathCache[p];
        var out = p;
        try {
            var target = p;
            // the file may not exist yet (output files): shorten its folder instead
            if (!fs.existsSync(p)) target = path.dirname(p);
            var res = child_process.execSync('cmd /d /c for %I in ("' + target.replace(/"/g, '') + '") do @echo %~sI', { encoding: 'utf8', windowsHide: true }).trim();
            if (res && !NON_ASCII.test(res)) out = (target === p) ? res : path.join(res, path.basename(p));
        } catch (e) {}
        _shortPathCache[p] = out;
        return out;
    }

    // Optional Silero VAD model placed next to the main model (ggml-silero-*.bin)
    function findVadModel(rootDir) {
        if (!fs || !path || !rootDir) return '';
        var dirs = [rootDir, path.join(rootDir, 'models')];
        for (var d = 0; d < dirs.length; d++) {
            try {
                var files = fs.readdirSync(dirs[d]);
                for (var i = 0; i < files.length; i++) {
                    if (/^ggml-silero.*\.bin$/i.test(files[i])) return path.join(dirs[d], files[i]);
                }
            } catch (e) {}
        }
        return '';
    }

    // Turn a spawn failure / unexpected kill into a message a user can act on
    function explainProcessFailure(toolName, code, signal, stderrText) {
        if (IS_MAC && (signal === 'SIGKILL' || code === 137)) {
            return toolName + " was blocked by macOS (Gatekeeper). Run install.command again, or open " +
                "System Settings > Privacy & Security and click 'Allow Anyway' for " + toolName + ".";
        }
        var tail = stderrText ? ("\n" + String(stderrText).slice(-300)) : "";
        return toolName + " failed with exit code " + code + (signal ? " (signal " + signal + ")" : "") + "." + tail;
    }

    var Bridge = {
        activeProcess: null,
        activeJobId: null,
        isCancelled: false,

        /**
         * Dynamically resolve the extension root directory and bundle locations
         */
        // Paths rarely change during a session; cache them briefly so frequent
        // callers (logging, diagnostics) don't hit the disk every time.
        _pathsCache: null,
        _pathsCacheAt: 0,
        preferredModel: "",     // file name chosen in the panel, e.g. "ggml-large-v3-turbo-q5_0.bin"

        setPreferredModel: function (fileName) {
            this.preferredModel = fileName || "";
            this._pathsCache = null;
        },

        /**
         * All Whisper models found next to the bundle (root and root/models).
         * [{ file, path, sizeMb, preset }]
         */
        listModels: function () {
            if (!fs || !path) return [];
            var paths = this.getPaths();
            var roots = [paths.rootDir, path.join(paths.rootDir, 'models')];
            var seen = {}, out = [];
            for (var r = 0; r < roots.length; r++) {
                var files = [];
                try { files = fs.readdirSync(roots[r]); } catch (e) { continue; }
                for (var i = 0; i < files.length; i++) {
                    var f = files[i];
                    if (!/^ggml-.*\.bin$/i.test(f) || /silero/i.test(f) || seen[f]) continue;
                    var full = path.join(roots[r], f);
                    var size = 0;
                    try { size = fs.statSync(full).size; } catch (eS) {}
                    if (size < 20 * 1024 * 1024) continue;     // not a usable model
                    seen[f] = true;
                    out.push({ file: f, path: full, sizeMb: Math.round(size / 1048576), preset: dtwPresetForModel(full) });
                }
            }
            out.sort(function (a, b) { return a.sizeMb - b.sizeMb; });
            return out;
        },

        getPaths: function (force) {
            var now = Date.now();
            if (!force && this._pathsCache && (now - this._pathsCacheAt) < 15000) {
                return this._pathsCache;
            }
            this._pathsCache = this._computePaths();
            this._pathsCacheAt = now;
            return this._pathsCache;
        },

        _computePaths: function () {
            var extPath = "";

            if (typeof window.__dirname !== 'undefined') {
                extPath = window.__dirname;
            } else if (typeof CSInterface !== 'undefined') {
                try {
                    var cs = new CSInterface();
                    extPath = cs.getSystemPath(SystemPath.EXTENSION);
                } catch (e) {
                    extPath = "";
                }
            }
            // CEP can return a file:// style or URI-encoded path on some hosts
            if (extPath && extPath.indexOf('file:') === 0) {
                extPath = extPath.replace(/^file:\/+/, IS_WIN ? '' : '/');
            }
            if (extPath && extPath.indexOf('%20') !== -1) {
                try { extPath = decodeURI(extPath); } catch (eDec) {}
            }

            // Search potential root locations
            var candidateRoots = [];
            function addRoot(r) {
                if (r && candidateRoots.indexOf(r) === -1) candidateRoots.push(r);
            }

            if (extPath && path && fs) {
                // 1. install-config.json written by install.ps1 / install.command
                try {
                    var cfgFile = path.join(extPath, 'install-config.json');
                    if (fs.existsSync(cfgFile)) {
                        var cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8').replace(/^\uFEFF/, ''));
                        if (cfg && cfg.rootDir && fs.existsSync(cfg.rootDir)) {
                            addRoot(cfg.rootDir);
                        }
                    }
                } catch (eCfg) {}

                // 2. Parent of the real extension folder (follows the symlink /
                //    junction the installers create back to the bundle folder)
                try {
                    addRoot(path.resolve(fs.realpathSync(extPath), '..'));
                } catch (eReal) {}

                // 3. Parent of the extension folder as CEP reports it, then the folder itself
                addRoot(path.resolve(extPath, '..'));
                addRoot(extPath);
            } else if (extPath) {
                addRoot(extPath);
            }

            if (isNode && process.env && process.env.SE_CAPTION_DIR) {
                addRoot(process.env.SE_CAPTION_DIR);
            }

            // 4. Per-user application data folder
            if (isNode && os && path) {
                if (IS_MAC) {
                    addRoot(path.join(os.homedir(), 'Library', 'Application Support', 'SE Caption Generator'));
                } else if (IS_WIN && process.env.APPDATA) {
                    addRoot(path.join(process.env.APPDATA, 'SE Caption Generator'));
                }
            }

            var resolvedModel = "";
            var resolvedTemp = "";
            var resolvedOutput = "";
            var resolvedRoot = candidateRoots[0] || extPath || "";
            var whisperPath = "";
            var ffmpegPath = "";

            if (path && fs) {
                // Model file: the one chosen in the panel, else the bundled ggml-small.bin
                var wanted = [];
                if (this.preferredModel) wanted.push(this.preferredModel);
                wanted.push('ggml-small.bin');
                for (var wm = 0; wm < wanted.length && !resolvedModel; wm++) {
                    for (var r = 0; r < candidateRoots.length; r++) {
                        var tries = [path.join(candidateRoots[r], wanted[wm]), path.join(candidateRoots[r], 'models', wanted[wm])];
                        for (var tm = 0; tm < tries.length; tm++) {
                            if (fs.existsSync(tries[tm])) {
                                resolvedModel = tries[tm];
                                resolvedRoot = candidateRoots[r];
                                break;
                            }
                        }
                        if (resolvedModel) break;
                    }
                }
                if (!resolvedModel) {
                    resolvedModel = path.join(resolvedRoot, 'ggml-small.bin');
                }

                // Bundled engine folders (platform specific) for every root,
                // followed by system folders (e.g. Homebrew on macOS)
                var engineDirs = [];
                var subdirs = engineSubdirs();
                // Prefer the root where the model was found
                var orderedRoots = [resolvedRoot].concat(candidateRoots.filter(function (x) { return x !== resolvedRoot; }));
                for (var er = 0; er < orderedRoots.length; er++) {
                    for (var sd = 0; sd < subdirs.length; sd++) {
                        engineDirs.push(path.join(orderedRoots[er], subdirs[sd]));
                    }
                }
                engineDirs = engineDirs.concat(systemBinDirs());

                whisperPath = findExecutable(engineDirs, WHISPER_NAMES);
                ffmpegPath = findExecutable(engineDirs, FFMPEG_NAMES);

                // Not found: report the expected bundled location for clearer errors
                var defaultEngine = path.join(resolvedRoot, IS_MAC ? path.join('engine', 'mac') : 'engine');
                if (!whisperPath) whisperPath = path.join(defaultEngine, WHISPER_NAMES[0]);
                if (!ffmpegPath) ffmpegPath = path.join(defaultEngine, FFMPEG_NAMES[0]);

                prepareExecutable(whisperPath);
                prepareExecutable(ffmpegPath);

                // Temp & Output directories with writable fallback
                resolvedTemp = path.join(resolvedRoot, 'temp');
                resolvedOutput = path.join(resolvedRoot, 'output');

                try {
                    if (!fs.existsSync(resolvedTemp)) {
                        fs.mkdirSync(resolvedTemp, { recursive: true });
                    }
                    fs.accessSync(resolvedTemp, fs.constants.W_OK);
                } catch (eMkTemp) {
                    if (os) {
                        resolvedTemp = path.join(os.tmpdir(), 'se_caption_generator', 'temp');
                        try {
                            if (!fs.existsSync(resolvedTemp)) fs.mkdirSync(resolvedTemp, { recursive: true });
                        } catch (eTmp) {}
                    }
                }

                try {
                    if (!fs.existsSync(resolvedOutput)) {
                        fs.mkdirSync(resolvedOutput, { recursive: true });
                    }
                    fs.accessSync(resolvedOutput, fs.constants.W_OK);
                } catch (eMkOut) {
                    if (os) {
                        resolvedOutput = path.join(os.tmpdir(), 'se_caption_generator', 'output');
                        try {
                            if (!fs.existsSync(resolvedOutput)) fs.mkdirSync(resolvedOutput, { recursive: true });
                        } catch (eOut) {}
                    }
                }
            } else {
                resolvedModel = 'ggml-small.bin';
                whisperPath = 'engine/' + WHISPER_NAMES[0];
                ffmpegPath = 'engine/' + FFMPEG_NAMES[0];
                resolvedTemp = 'temp';
                resolvedOutput = 'output';
            }

            return {
                vadModelPath: findVadModel(resolvedRoot),
                dtwPreset: dtwPresetForModel(resolvedModel),
                platform: PLATFORM,
                arch: ARCH,
                extensionDir: extPath,
                rootDir: resolvedRoot,
                modelPath: resolvedModel,
                engineDir: path ? path.dirname(whisperPath) : 'engine',
                ffmpegPath: ffmpegPath,
                whisperPath: whisperPath,
                tempDir: resolvedTemp,
                outputDir: resolvedOutput
            };
        },

        /**
         * Reveal a file (or open a folder) in Finder / Explorer
         */
        revealInFileManager: function (targetPath) {
            if (!isNode || !targetPath) return false;
            try {
                var child;
                if (IS_MAC) {
                    child = child_process.spawn('/usr/bin/open', ['-R', targetPath], { detached: true, stdio: 'ignore' });
                } else if (IS_WIN) {
                    child = child_process.spawn('explorer.exe', ['/select,', targetPath], { detached: true, stdio: 'ignore' });
                } else {
                    child = child_process.spawn('xdg-open', [path.dirname(targetPath)], { detached: true, stdio: 'ignore' });
                }
                child.on('error', function () {});
                child.unref();
                return true;
            } catch (e) {
                return false;
            }
        },

        /**
         * Check status of required binaries and models
         */
        checkEnvironment: function () {
            if (!isNode) {
                return {
                    ready: false,
                    isNode: false,
                    hasModel: false,
                    hasFfmpeg: false,
                    hasWhisper: false,
                    modelSize: 0,
                    error: "CEP Node.js runtime is disabled or unavailable."
                };
            }

            try {
                var paths = this.getPaths(true);
                var hasModel = fs.existsSync(paths.modelPath);
                var hasFfmpeg = fs.existsSync(paths.ffmpegPath);
                var hasWhisper = fs.existsSync(paths.whisperPath);

                var modelSize = 0;
                var modelReadable = false;
                if (hasModel) {
                    try {
                        var stat = fs.statSync(paths.modelPath);
                        modelSize = stat.size;
                        fs.accessSync(paths.modelPath, fs.constants.R_OK);
                        modelReadable = true;
                    } catch (eStat) {}
                }

                return {
                    ready: (hasModel && hasFfmpeg && hasWhisper && modelReadable),
                    isNode: true,
                    paths: paths,
                    hasModel: hasModel,
                    modelSize: modelSize,
                    modelReadable: modelReadable,
                    hasFfmpeg: hasFfmpeg,
                    hasWhisper: hasWhisper,
                    cpuCores: os ? os.cpus().length : 4
                };
            } catch (eEnv) {
                return {
                    ready: false,
                    isNode: true,
                    hasModel: false,
                    hasFfmpeg: false,
                    hasWhisper: false,
                    modelSize: 0,
                    error: eEnv.message
                };
            }
        },

        /**
         * Create a unique temp folder for a generation job
         */
        createJobTempDir: function () {
            var paths = this.getPaths();
            var jobId = "job-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
            var jobDir = path.join(paths.tempDir, jobId);

            if (!fs.existsSync(paths.tempDir)) {
                fs.mkdirSync(paths.tempDir, { recursive: true });
            }
            if (!fs.existsSync(jobDir)) {
                fs.mkdirSync(jobDir, { recursive: true });
            }

            this.activeJobId = jobId;
            return {
                jobId: jobId,
                jobDir: jobDir
            };
        },

        /**
         * Clean up a temp directory
         */
        cleanTempDir: function (jobDir) {
            if (!isNode || !jobDir || !fs.existsSync(jobDir)) return;
            try {
                var files = fs.readdirSync(jobDir);
                for (var i = 0; i < files.length; i++) {
                    var filePath = path.join(jobDir, files[i]);
                    if (fs.existsSync(filePath)) {
                        fs.unlinkSync(filePath);
                    }
                }
                fs.rmdirSync(jobDir);
            } catch (err) {
                console.warn("Could not clean temp directory: " + err.message);
            }
        },

        /**
         * Clean all temp folders in root/temp
         */
        clearAllTempFiles: function () {
            if (!isNode) return { success: false, error: "Node unavailable" };
            try {
                var paths = this.getPaths();
                if (fs.existsSync(paths.tempDir)) {
                    var items = fs.readdirSync(paths.tempDir);
                    var count = 0;
                    for (var i = 0; i < items.length; i++) {
                        var p = path.join(paths.tempDir, items[i]);
                        var stat = fs.statSync(p);
                        if (stat.isDirectory()) {
                            this.cleanTempDir(p);
                            count++;
                        } else {
                            fs.unlinkSync(p);
                            count++;
                        }
                    }
                    return { success: true, count: count };
                }
                return { success: true, count: 0 };
            } catch (e) {
                return { success: false, error: e.message };
            }
        },

        /**
         * Cancel current running operation
         */
        cancel: function () {
            this.isCancelled = true;
            if (this.activeProcess) {
                try {
                    this.activeProcess.kill('SIGKILL');
                } catch (e) {
                    try {
                        // Windows taskkill fallback
                        if (process.platform === 'win32' && this.activeProcess.pid) {
                            child_process.execSync('taskkill /pid ' + this.activeProcess.pid + ' /T /F');
                        }
                    } catch (ignore) {}
                }
                this.activeProcess = null;
            }
        },

        /**
         * Step 1: Extract audio using bundled FFmpeg to 16kHz mono WAV
         */
        /**
         * opts: { startSec, durationSec (extract only part of the file),
         *         voiceBoost (denoise + level speech before transcription) }
         */
        extractAudio: function (inputVideoPath, outputWavPath, onProgress, opts) {
            opts = opts || {};
            var self = this;
            return new Promise(function (resolve, reject) {
                self.isCancelled = false;
                var paths = self.getPaths();

                if (!fs.existsSync(paths.ffmpegPath)) {
                    return reject(new Error("FFmpeg executable not found at: " + paths.ffmpegPath));
                }
                if (!fs.existsSync(inputVideoPath)) {
                    return reject(new Error("Input media file does not exist: " + inputVideoPath));
                }

                // FFmpeg command args for 16kHz mono 16-bit PCM WAV (optimal for whisper.cpp)
                var args = ["-y", "-hide_banner"];
                var startSec = Number(opts.startSec) || 0;
                var durSec = Number(opts.durationSec) || 0;
                if (startSec > 0.001) args.push("-ss", startSec.toFixed(3));
                args.push("-i", safeArgPath(inputVideoPath));
                if (durSec > 0) args.push("-t", durSec.toFixed(3));
                args.push("-vn", "-sn", "-dn");
                if (opts.voiceBoost) {
                    // Remove rumble, reduce steady noise, even out the level
                    args.push("-af", "highpass=f=80,afftdn=nf=-25,dynaudnorm=f=250:g=15:p=0.9");
                }
                args.push("-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1", safeArgPath(outputWavPath));

                var proc = child_process.spawn(paths.ffmpegPath, args, {
                    windowsHide: true
                });

                self.activeProcess = proc;

                var stderrOutput = "";

                proc.stderr.on('data', function (data) {
                    var str = data.toString();
                    stderrOutput += str;
                    // Detect ffmpeg time progress if needed
                    var timeMatch = str.match(/time=(\d{2}):(\d{2}):(\d{2}\.\d{2})/);
                    if (timeMatch && onProgress) {
                        var done = (+timeMatch[1]) * 3600 + (+timeMatch[2]) * 60 + parseFloat(timeMatch[3]);
                        var pct = (durSec > 0) ? Math.min(100, Math.round(done / durSec * 100)) : null;
                        onProgress({ stage: "Extracting audio", detail: timeMatch[1] + ":" + timeMatch[2] + ":" + timeMatch[3], percent: pct });
                    }
                });

                proc.on('error', function (err) {
                    self.activeProcess = null;
                    reject(new Error("Failed to spawn FFmpeg: " + err.message));
                });

                proc.on('close', function (code, closeSignal) {
                    self.activeProcess = null;
                    if (self.isCancelled) {
                        return reject(new Error("Audio extraction was cancelled by user."));
                    }
                    if (code === 0 && fs.existsSync(outputWavPath)) {
                        resolve(outputWavPath);
                    } else {
                        reject(new Error(explainProcessFailure("FFmpeg", code, closeSignal, stderrOutput)));
                    }
                });
            });
        },

        /**
         * Step 2: Transcribe WAV using bundled whisper-cli (whisper.cpp)
         */
        /**
         * Build whisper-cli arguments from user options.
         * options: { language, quality, threads, precise (DTW), suppressNonSpeech,
         *            vocabulary, translate, useVad }
         */
        buildWhisperArgs: function (paths, wavPath, outputBase, options, useDtw) {
            var threads = options.threads || Math.max(2, Math.min(8, os ? os.cpus().length : 4));
            var lang = options.language || "auto";

            var args = [
                "-m", safeArgPath(paths.modelPath),
                "-f", safeArgPath(wavPath),
                "-ojf",                // full JSON: tokens with timestamps (+ t_dtw)
                "-of", safeArgPath(outputBase),
                "-l", lang,
                "-t", String(threads),
                "--print-progress"
            ];

            if (options.quality === "fast") {
                args.push("-bo", "1", "-bs", "1");
            } else if (options.quality === "balanced") {
                args.push("-bo", "2", "-bs", "2");
            } else {
                args.push("-bo", "5", "-bs", "5");
            }

            // Precise word timing: DTW on the cross-attention heads (needs flash attention off)
            if (useDtw && paths.dtwPreset) {
                args.push("--dtw", paths.dtwPreset, "-nfa");
            }

            // Suppress non-speech tokens ([Music], (laughs), ...)
            if (options.suppressNonSpeech !== false) args.push("-sns");

            // Names / brands / jargon the model should prefer
            var vocab = String(options.vocabulary || "").replace(/[\r\n]+/g, ", ").replace(/\s{2,}/g, " ").trim();
            if (vocab && IS_WIN && NON_ASCII.test(vocab)) {
                // Would arrive garbled through the Windows code page and confuse the model
                if (window.SE_Diagnostics) window.SE_Diagnostics.log("WARN", "Vocabulary with non-Latin characters is skipped on Windows", vocab.slice(0, 80));
                vocab = vocab.replace(/[^\x00-\x7F]+/g, " ").replace(/\s*,\s*(,\s*)+/g, ", ").replace(/^[\s,]+|[\s,]+$/g, "").replace(/\s{2,}/g, " ");
            }
            if (vocab) args.push("--prompt", vocab.slice(0, 600));

            if (options.translate) args.push("-tr");

            if (options.useVad && paths.vadModelPath) {
                args.push("--vad", "-vm", safeArgPath(paths.vadModelPath));
            }
            return args;
        },

        /**
         * Step 2: Transcribe WAV with whisper-cli. Retries once without DTW if a
         * precise-timing run fails (older engines / unusual models).
         */
        transcribeAudio: function (wavPath, options, onProgress) {
            var self = this;
            options = options || {};
            var wantDtw = options.precise !== false && !!self.getPaths().dtwPreset;
            return self._runWhisper(wavPath, options, onProgress, wantDtw).catch(function (err) {
                if (wantDtw && !self.isCancelled) {
                    if (window.SE_Diagnostics) window.SE_Diagnostics.log("WARN", "Precise timing run failed, retrying with standard timing", err.message);
                    if (onProgress) onProgress({ stage: "Transcribing", percent: 0, detail: "Retrying with standard timing..." });
                    return self._runWhisper(wavPath, options, onProgress, false);
                }
                throw err;
            });
        },

        _runWhisper: function (wavPath, options, onProgress, useDtw) {
            var self = this;
            return new Promise(function (resolve, reject) {
                self.isCancelled = false;
                var paths = self.getPaths();

                if (!fs.existsSync(paths.whisperPath)) {
                    return reject(new Error("Whisper executable not found at: " + paths.whisperPath));
                }
                if (!fs.existsSync(paths.modelPath)) {
                    return reject(new Error("Whisper model not found at: " + paths.modelPath));
                }
                if (!fs.existsSync(wavPath)) {
                    return reject(new Error("Audio WAV file not found: " + wavPath));
                }

                var jobDir = path.dirname(wavPath);
                var outputBase = path.join(jobDir, "transcript");
                var outputJsonPath = outputBase + ".json";
                try { if (fs.existsSync(outputJsonPath)) fs.unlinkSync(outputJsonPath); } catch (eOld) {}

                var args = self.buildWhisperArgs(paths, wavPath, outputBase, options, useDtw);
                if (window.SE_Diagnostics) window.SE_Diagnostics.log("INFO", "Running whisper-cli", { dtw: !!useDtw, args: args.join(" ").slice(0, 400) });

                var proc = child_process.spawn(paths.whisperPath, args, {
                    windowsHide: true,
                    cwd: paths.engineDir
                });

                self.activeProcess = proc;
                var detectedLang = null;
                var whisperStderrTail = "";

                proc.stderr.on('data', function (data) {
                    var text = data.toString();
                    whisperStderrTail = (whisperStderrTail + text).slice(-2000);

                    var progMatch = text.match(/progress\s*=\s*(\d+)%/i);
                    if (progMatch && onProgress) {
                        onProgress({ stage: "Transcribing", percent: parseInt(progMatch[1], 10) });
                    }

                    var langMatch = text.match(/auto-detected language:\s*([a-zA-Z]+)/i);
                    if (langMatch) {
                        detectedLang = langMatch[1];
                        if (onProgress) onProgress({ stage: "Transcribing", detectedLanguage: detectedLang });
                    }
                });

                proc.stdout.on('data', function (data) {
                    var text = data.toString();
                    var timeMatch = text.match(/\[(\d{2}:\d{2}:\d{2}\.\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}\.\d{3})\]/);
                    if (timeMatch && onProgress) {
                        onProgress({ stage: "Transcribing", timestamp: timeMatch[2] });
                    }
                });

                proc.on('error', function (err) {
                    self.activeProcess = null;
                    reject(new Error("Failed to start whisper-cli: " + err.message));
                });

                proc.on('close', function (code, closeSignal) {
                    self.activeProcess = null;
                    if (self.isCancelled) {
                        return reject(new Error("Transcription was cancelled by user."));
                    }

                    if (code === 0 && fs.existsSync(outputJsonPath)) {
                        try {
                            var rawJson = fs.readFileSync(outputJsonPath, 'utf8');
                            var parsed = JSON.parse(rawJson);
                            if (detectedLang && (!parsed.result || !parsed.result.language)) {
                                parsed.result = parsed.result || {};
                                parsed.result.language = detectedLang;
                            }
                            resolve({
                                raw: parsed,
                                jsonPath: outputJsonPath,
                                usedDtw: !!useDtw,
                                detectedLanguage: detectedLang || (parsed.result && parsed.result.language)
                            });
                        } catch (parseErr) {
                            reject(new Error("Failed to read the Whisper result: " + parseErr.message));
                        }
                    } else {
                        reject(new Error(explainProcessFailure("Whisper", code, closeSignal, whisperStderrTail)));
                    }
                });
            });
        }
    };

    window.SE_Bridge = Bridge;

})(window);
