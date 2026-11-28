/**
 * SE Caption Generator - Diagnostics & System Health Engine
 * 
 * Provides isolated, timeout-guarded diagnostic runners for Whisper CLI,
 * FFmpeg, Local Model file, and After Effects ExtendScript bridge,
 * plus a centralized debug logger.
 */

(function (window) {
    'use strict';

    var isNode = (typeof require !== 'undefined');
    var child_process = isNode ? require('child_process') : null;
    var fs = isNode ? require('fs') : null;
    var path = isNode ? require('path') : null;

    var Diagnostics = {
        logs: [],
        MAX_LOGS: 500,
        lastTranscriptionDurationMs: null,

        /**
         * Centralized Logger: writes to memory array and extension.log file
         */
        log: function (level, message, details) {
            var entry = {
                timestamp: new Date().toISOString(),
                level: (level || "INFO").toUpperCase(),
                message: String(message || ""),
                details: details || null
            };

            this.logs.push(entry);
            if (this.logs.length > this.MAX_LOGS) {
                this.logs.shift();
            }

            var consoleFn = (entry.level === "ERROR") ? console.error : (entry.level === "WARN" ? console.warn : console.log);
            if (typeof consoleFn === 'function') {
                consoleFn("[SE-Diagnostics " + entry.level + "] " + entry.message, details || "");
            }

            // Persist to local log file if in Node environment
            if (isNode && fs && path && window.SE_Bridge) {
                try {
                    var paths = window.SE_Bridge.getPaths();
                    if (paths && paths.tempDir) {
                        var logFile = path.join(paths.tempDir, "extension.log");
                        var detailsStr = "";
                        if (details) {
                            try {
                                detailsStr = " | " + (typeof details === 'object' ? JSON.stringify(details) : String(details));
                            } catch (eDet) {
                                detailsStr = " | [Object]";
                            }
                        }
                        var line = "[" + entry.timestamp + "] [" + entry.level + "] " + entry.message + detailsStr + "\n";
                        fs.appendFileSync(logFile, line, 'utf8');
                        // Keep the log small: when it passes 1 MB keep the newest ~250 KB
                        this._writes = (this._writes || 0) + 1;
                        if (this._writes % 50 === 1) {
                            var st = fs.statSync(logFile);
                            if (st.size > 1024 * 1024) {
                                var content = fs.readFileSync(logFile, 'utf8');
                                var keep = content.slice(-250 * 1024);
                                keep = keep.slice(keep.indexOf("\n") + 1);
                                fs.writeFileSync(logFile, "[log trimmed]\n" + keep, 'utf8');
                            }
                        }
                    }
                } catch (eLog) {}
            }
        },

        getLogs: function () {
            return this.logs;
        },

        clearLogs: function () {
            this.logs = [];
            if (isNode && fs && path && window.SE_Bridge) {
                try {
                    var paths = window.SE_Bridge.getPaths();
                    var logFile = path.join(paths.tempDir, "extension.log");
                    if (fs.existsSync(logFile)) {
                        fs.writeFileSync(logFile, "", 'utf8');
                    }
                } catch (e) {}
            }
        },

        getLogFileContent: function () {
            if (isNode && fs && path && window.SE_Bridge) {
                try {
                    var paths = window.SE_Bridge.getPaths();
                    var logFile = path.join(paths.tempDir, "extension.log");
                    if (fs.existsSync(logFile)) {
                        return fs.readFileSync(logFile, 'utf8');
                    }
                } catch (e) {}
            }
            return this.logs.map(function (l) {
                var det = l.details ? (" | " + (typeof l.details === 'object' ? JSON.stringify(l.details) : l.details)) : "";
                return "[" + l.timestamp + "] [" + l.level + "] " + l.message + det;
            }).join("\n");
        },

        /**
         * 1. Independent Whisper Executable Check
         * Statuses: Available | Not Found | Invalid | Error | Timed Out
         */
        checkWhisper: function (timeoutMs) {
            var self = this;
            var timeout = timeoutMs || 6000;

            return new Promise(function (resolve) {
                if (!isNode || !child_process || !fs || !window.SE_Bridge) {
                    self.log("WARN", "Whisper check: Node environment unavailable");
                    return resolve({
                        status: "Error",
                        ok: false,
                        message: "Node.js environment unavailable in CEP.",
                        details: null
                    });
                }

                var paths = window.SE_Bridge.getPaths();
                var whisperPath = paths.whisperPath;

                if (!whisperPath || !fs.existsSync(whisperPath)) {
                    self.log("WARN", "Whisper check: Executable not found", { path: whisperPath });
                    return resolve({
                        status: "Not Found",
                        ok: false,
                        path: whisperPath,
                        message: "whisper-cli executable not found at: " + whisperPath
                    });
                }

                var resolved = false;
                var timer = setTimeout(function () {
                    if (resolved) return;
                    resolved = true;
                    if (proc && !proc.killed) {
                        try { proc.kill(); } catch (eK) {}
                    }
                    self.log("WARN", "Whisper execution timed out after " + timeout + "ms");
                    resolve({
                        status: "Timed Out",
                        ok: false,
                        path: whisperPath,
                        message: "Whisper execution timed out after " + timeout + "ms"
                    });
                }, timeout);

                var proc = null;
                var startTime = Date.now();

                try {
                    proc = child_process.execFile(whisperPath, ['--version'], {
                        windowsHide: true,
                        cwd: paths.engineDir,
                        timeout: timeout
                    }, function (err, stdout, stderr) {
                        if (resolved) return;
                        resolved = true;
                        clearTimeout(timer);

                        var durationMs = Date.now() - startTime;
                        var combined = (stdout || "") + "\n" + (stderr || "");

                        // Look for version string or usage
                        var verMatch = combined.match(/whisper(?:\.cpp)?\s+version:\s*([^\r\n]+)/i);
                        var verStr = verMatch ? verMatch[1].trim() : "";

                        if (err && !stdout && !stderr) {
                            self.log("ERROR", "Whisper execution error", { error: err.message });
                            return resolve({
                                status: "Error",
                                ok: false,
                                path: whisperPath,
                                exitCode: err.code || -1,
                                durationMs: durationMs,
                                message: "Whisper execution failed: " + err.message
                            });
                        }

                        if (combined.indexOf("whisper") !== -1 || combined.indexOf("usage:") !== -1 || (err === null && stdout)) {
                            var displayVersion = verStr ? ("v" + verStr) : "Ready";
                            self.log("INFO", "Whisper verified: " + displayVersion + " in " + durationMs + "ms");
                            return resolve({
                                status: "Available",
                                ok: true,
                                path: whisperPath,
                                version: displayVersion,
                                rawVersion: verStr,
                                stdout: stdout ? stdout.trim() : "",
                                durationMs: durationMs,
                                message: "Whisper CLI OK (" + displayVersion + ")"
                            });
                        }

                        self.log("WARN", "Whisper returned unexpected output", { output: combined.slice(0, 200) });
                        resolve({
                            status: "Invalid",
                            ok: false,
                            path: whisperPath,
                            durationMs: durationMs,
                            message: "Whisper executable returned unexpected output."
                        });
                    });
                } catch (spawnErr) {
                    if (resolved) return;
                    resolved = true;
                    clearTimeout(timer);
                    self.log("ERROR", "Whisper spawn exception", { error: spawnErr.message });
                    resolve({
                        status: "Error",
                        ok: false,
                        path: whisperPath,
                        message: "Exception spawning Whisper: " + spawnErr.message
                    });
                }
            });
        },

        /**
         * 2. Independent FFmpeg Executable Check
         * Statuses: Available | Not Found | Invalid | Error | Timed Out
         */
        checkFFmpeg: function (timeoutMs) {
            var self = this;
            var timeout = timeoutMs || 6000;

            return new Promise(function (resolve) {
                if (!isNode || !child_process || !fs || !window.SE_Bridge) {
                    self.log("WARN", "FFmpeg check: Node environment unavailable");
                    return resolve({
                        status: "Error",
                        ok: false,
                        message: "Node.js environment unavailable in CEP.",
                        details: null
                    });
                }

                var paths = window.SE_Bridge.getPaths();
                var ffmpegPath = paths.ffmpegPath;

                if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
                    self.log("WARN", "FFmpeg check: Executable not found", { path: ffmpegPath });
                    return resolve({
                        status: "Not Found",
                        ok: false,
                        path: ffmpegPath,
                        message: "FFmpeg binary not found at: " + ffmpegPath
                    });
                }

                var resolved = false;
                var timer = setTimeout(function () {
                    if (resolved) return;
                    resolved = true;
                    if (proc && !proc.killed) {
                        try { proc.kill(); } catch (eK) {}
                    }
                    self.log("WARN", "FFmpeg execution timed out after " + timeout + "ms");
                    resolve({
                        status: "Timed Out",
                        ok: false,
                        path: ffmpegPath,
                        message: "FFmpeg execution timed out after " + timeout + "ms"
                    });
                }, timeout);

                var proc = null;
                var startTime = Date.now();

                try {
                    proc = child_process.execFile(ffmpegPath, ['-version'], {
                        windowsHide: true,
                        timeout: timeout
                    }, function (err, stdout, stderr) {
                        if (resolved) return;
                        resolved = true;
                        clearTimeout(timer);

                        var durationMs = Date.now() - startTime;
                        var combined = (stdout || "") + "\n" + (stderr || "");

                        if (err && !stdout) {
                            self.log("ERROR", "FFmpeg execution error", { error: err.message });
                            return resolve({
                                status: "Error",
                                ok: false,
                                path: ffmpegPath,
                                exitCode: err.code || -1,
                                durationMs: durationMs,
                                message: "FFmpeg execution failed: " + err.message
                            });
                        }

                        if (combined.indexOf("ffmpeg version") !== -1) {
                            var firstLine = (stdout || "").split("\n")[0].trim();
                            var verMatch = firstLine.match(/ffmpeg\s+version\s+([^\s]+)/i);
                            var verStr = verMatch ? ("v" + verMatch[1]) : "Ready";

                            self.log("INFO", "FFmpeg verified: " + firstLine + " in " + durationMs + "ms");
                            return resolve({
                                status: "Available",
                                ok: true,
                                path: ffmpegPath,
                                version: verStr,
                                fullVersionLine: firstLine,
                                durationMs: durationMs,
                                message: "FFmpeg OK (" + verStr + ")"
                            });
                        }

                        self.log("WARN", "FFmpeg returned unexpected output", { output: combined.slice(0, 200) });
                        resolve({
                            status: "Invalid",
                            ok: false,
                            path: ffmpegPath,
                            durationMs: durationMs,
                            message: "FFmpeg executable returned unexpected output."
                        });
                    });
                } catch (spawnErr) {
                    if (resolved) return;
                    resolved = true;
                    clearTimeout(timer);
                    self.log("ERROR", "FFmpeg spawn exception", { error: spawnErr.message });
                    resolve({
                        status: "Error",
                        ok: false,
                        path: ffmpegPath,
                        message: "Exception spawning FFmpeg: " + spawnErr.message
                    });
                }
            });
        },

        /**
         * 3. Independent Local Model File Check
         * Statuses: Available | Not Found | Invalid Size | Unreadable
         */
        checkModel: function (timeoutMs) {
            var self = this;
            return new Promise(function (resolve) {
                if (!isNode || !fs || !window.SE_Bridge) {
                    self.log("WARN", "Model check: Node environment unavailable");
                    return resolve({
                        status: "Unreadable",
                        ok: false,
                        message: "Node.js environment unavailable in CEP."
                    });
                }

                try {
                    var paths = window.SE_Bridge.getPaths();
                    var modelPath = paths.modelPath;

                    if (!modelPath || !fs.existsSync(modelPath)) {
                        self.log("WARN", "Model check: File not found", { path: modelPath });
                        return resolve({
                            status: "Not Found",
                            ok: false,
                            path: modelPath,
                            message: "Whisper model not found at: " + modelPath
                        });
                    }

                    var stat = fs.statSync(modelPath);
                    var sizeBytes = stat.size;
                    var sizeMb = Math.round(sizeBytes / (1024 * 1024));

                    // Smallest usable multilingual model (base, quantized) is ~50 MB
                    if (sizeBytes < (20 * 1024 * 1024)) {
                        self.log("WARN", "Model check: Invalid file size", { sizeBytes: sizeBytes, sizeMb: sizeMb });
                        return resolve({
                            status: "Invalid Size",
                            ok: false,
                            path: modelPath,
                            sizeBytes: sizeBytes,
                            sizeMb: sizeMb,
                            message: "Model file is too small (" + sizeMb + " MB) - it may be incomplete."
                        });
                    }

                    // Test readability
                    try {
                        if (fs.constants && typeof fs.constants.R_OK !== 'undefined') {
                            fs.accessSync(modelPath, fs.constants.R_OK);
                        }
                        var fd = fs.openSync(modelPath, 'r');
                        var BufClass = (typeof Buffer !== 'undefined') ? Buffer : (typeof require !== 'undefined' ? require('buffer').Buffer : null);
                        if (BufClass) {
                            var buf = BufClass.alloc ? BufClass.alloc(512) : new BufClass(512);
                            fs.readSync(fd, buf, 0, 512, 0);
                        }
                        fs.closeSync(fd);
                    } catch (readErr) {
                        self.log("ERROR", "Model check: Unreadable file", { error: readErr.message });
                        return resolve({
                            status: "Unreadable",
                            ok: false,
                            path: modelPath,
                            sizeMb: sizeMb,
                            message: "Model file exists but cannot be read: " + readErr.message
                        });
                    }

                    var modelName = path.basename(modelPath);
                    self.log("INFO", "Model verified: " + modelName + " (" + sizeMb + " MB)");
                    return resolve({
                        status: "Available",
                        ok: true,
                        path: modelPath,
                        sizeBytes: sizeBytes,
                        sizeMb: sizeMb,
                        message: modelName + " verified (" + sizeMb + " MB)"
                    });
                } catch (e) {
                    self.log("ERROR", "Model check exception", { error: e.message });
                    resolve({
                        status: "Unreadable",
                        ok: false,
                        message: "Exception checking model: " + e.message
                    });
                }
            });
        },

        /**
         * 4. Independent ExtendScript / After Effects Host Connection Check
         * Statuses: Connected | Host Not Responding | Script Error | Timed Out
         */
        checkAEConnection: function (timeoutMs) {
            var self = this;
            var timeout = timeoutMs || 6000;

            return new Promise(function (resolve) {
                if (typeof CSInterface === 'undefined') {
                    self.log("INFO", "AE Host Check: CSInterface not loaded (Standalone Mode)");
                    return resolve({
                        status: "Host Not Responding",
                        ok: false,
                        message: "CSInterface not loaded (Standalone browser/test mode)."
                    });
                }

                var resolved = false;
                var timer = setTimeout(function () {
                    if (resolved) return;
                    resolved = true;
                    self.log("WARN", "AE Host Check timed out after " + timeout + "ms");
                    resolve({
                        status: "Timed Out",
                        ok: false,
                        message: "After Effects host did not respond within " + timeout + "ms."
                    });
                }, timeout);

                try {
                    var cs = new CSInterface();

                    // Step 1: Ping host
                    cs.evalScript("seCaptionGeneratorPing()", function (pingResult) {
                        if (resolved) return;

                        var cleanPing = String(pingResult || "").replace(/^["']|["']$/g, "").trim();

                        if (cleanPing === "SE_CAPTION_GENERATOR_AE_OK") {
                            // Step 2: Fetch structured details
                            cs.evalScript("SE_checkAEConnection()", function (connResult) {
                                if (resolved) return;
                                resolved = true;
                                clearTimeout(timer);

                                try {
                                    var data = JSON.parse(connResult);
                                    if (data && (data.ok === true || data.status === "ok")) {
                                        var ver = data.appVersion || data.version || "Unknown";
                                        var proj = data.projectName || "Unsaved Project";
                                        self.log("INFO", "AE Host Connected: AE " + ver + " (" + proj + ")");
                                        resolve({
                                            status: "Connected",
                                            ok: true,
                                            app: data.app || "Adobe After Effects",
                                            version: ver,
                                            projectName: proj,
                                            hasActiveComp: !!data.hasActiveComp,
                                            message: "Connected to After Effects " + ver + " (" + proj + ")",
                                            details: data
                                        });
                                    } else {
                                        var errMsg = (data && (data.error || data.message)) ? (data.error || data.message) : "Unknown host error";
                                        self.log("WARN", "AE Host script returned error", { error: errMsg });
                                        resolve({
                                            status: "Script Error",
                                            ok: false,
                                            message: "AE Script Error: " + errMsg
                                        });
                                    }
                                } catch (parseErr) {
                                    self.log("ERROR", "Failed to parse AE response", { raw: connResult });
                                    resolve({
                                        status: "Script Error",
                                        ok: false,
                                        message: "Invalid response from After Effects: " + connResult
                                    });
                                }
                            });
                        } else if (cleanPing.indexOf("EvalScript_Error") !== -1 || cleanPing.indexOf("EvalScript_Unavailable") !== -1) {
                            resolved = true;
                            clearTimeout(timer);
                            self.log("WARN", "AE Host bridge unavailable", { ping: cleanPing });
                            resolve({
                                status: "Host Not Responding",
                                ok: false,
                                message: "CEP Host bridge not available: " + cleanPing
                            });
                        } else {
                            // Ping returned an ExtendScript runtime error or function undefined
                            resolved = true;
                            clearTimeout(timer);
                            self.log("WARN", "AE Ping returned unexpected output", { output: cleanPing });
                            resolve({
                                status: "Script Error",
                                ok: false,
                                message: "Host ping returned unexpected output: " + cleanPing
                            });
                        }
                    });
                } catch (e) {
                    if (resolved) return;
                    resolved = true;
                    clearTimeout(timer);
                    self.log("ERROR", "Exception calling AE bridge", { error: e.message });
                    resolve({
                        status: "Host Not Responding",
                        ok: false,
                        message: "Exception connecting to After Effects: " + e.message
                    });
                }
            });
        },

        /**
         * Backward compatible UI test wrappers
         */
        testWhisper: function () {
            var self = this;
            return this.checkWhisper(7000).then(function (res) {
                return {
                    success: res.ok,
                    status: res.status,
                    message: res.message,
                    details: res
                };
            });
        },

        testFFmpeg: function () {
            var self = this;
            return this.checkFFmpeg(7000).then(function (res) {
                return {
                    success: res.ok,
                    status: res.status,
                    message: res.message,
                    details: res
                };
            });
        },

        testModel: function () {
            return this.checkModel(5000).then(function (res) {
                return {
                    success: res.ok,
                    status: res.status,
                    message: res.message,
                    details: res
                };
            });
        },

        testAEConnection: function () {
            return this.checkAEConnection(7000).then(function (res) {
                return {
                    success: res.ok,
                    status: res.status,
                    message: res.message,
                    details: res
                };
            });
        }
    };

    window.SE_Diagnostics = Diagnostics;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = Diagnostics;
    }
})(typeof window !== 'undefined' ? window : global);
