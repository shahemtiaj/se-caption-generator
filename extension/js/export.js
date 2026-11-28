/**
 * SE Caption Generator - Transcript Exporter
 * 
 * Exports generated transcripts to standard industry formats:
 * SRT (SubRip), VTT (WebVTT), TXT (plain text), and JSON.
 */

(function (window) {
    'use strict';

    var isNode = (typeof require !== 'undefined');
    var fs = isNode ? require('fs') : null;
    var path = isNode ? require('path') : null;

    var Exporter = {
        /**
         * Format seconds to SRT timestamp: "HH:MM:SS,mmm"
         */
        formatSrtTime: function (seconds) {
            var s = Math.max(0, seconds);
            var hours = Math.floor(s / 3600);
            var mins = Math.floor((s % 3600) / 60);
            var secs = Math.floor(s % 60);
            var ms = Math.floor((s - Math.floor(s)) * 1000);

            function pad(n, z) {
                var str = "000" + n;
                return str.substr(str.length - (z || 2));
            }

            return pad(hours) + ":" + pad(mins) + ":" + pad(secs) + "," + pad(ms, 3);
        },

        /**
         * Format seconds to WebVTT timestamp: "HH:MM:SS.mmm"
         */
        formatVttTime: function (seconds) {
            return this.formatSrtTime(seconds).replace(',', '.');
        },

        /**
         * Convert captions array to SRT format
         */
        toSRT: function (captions) {
            if (!captions || captions.length === 0) return "";
            var lines = [];
            for (var i = 0; i < captions.length; i++) {
                var c = captions[i];
                lines.push(String(i + 1));
                lines.push(this.formatSrtTime(c.startSec || c.start) + " --> " + this.formatSrtTime(c.endSec || c.end));
                lines.push(String(c.text || c.textPlain || "").replace(/\r?\n/g, "\r\n"));
                lines.push(""); // blank line
            }
            return lines.join("\r\n");
        },

        /**
         * Convert captions array to WebVTT format
         */
        toVTT: function (captions) {
            if (!captions || captions.length === 0) return "WEBVTT\n\n";
            var lines = ["WEBVTT", ""];
            for (var i = 0; i < captions.length; i++) {
                var c = captions[i];
                lines.push(this.formatVttTime(c.startSec || c.start) + " --> " + this.formatVttTime(c.endSec || c.end));
                lines.push(c.text || c.textPlain || "");
                lines.push("");
            }
            return lines.join("\n");
        },

        /**
         * Convert captions to plain text
         */
        toTXT: function (captions) {
            if (!captions || captions.length === 0) return "";
            return captions.map(function (c) {
                return (c.textPlain || c.text || "").replace(/\n/g, ' ');
            }).join(" ");
        },

        /**
         * Convert captions and metadata to JSON
         */
        toJSON: function (captions, metadata) {
            var data = {
                generator: "SE Caption Generator",
                version: "1.2.0",
                exportedAt: new Date().toISOString(),
                metadata: metadata || {},
                captions: captions || []
            };
            return JSON.stringify(data, null, 2);
        },

        /**
         * Parse SubRip (.srt) or WebVTT (.vtt) text into cues: [{ start, end, text }]
         * Handles BOMs, Windows line endings, cue settings, and basic <i>/<b>/{\an8} tags.
         */
        parseSubtitles: function (text) {
            var src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
            var blocks = src.split(/\n\s*\n/);
            var cues = [];
            var timeRe = /((?:\d+:)?\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[,.]\d{1,3})/;
            function toSec(t) {
                var parts = t.replace(',', '.').split(':');
                var sec = 0;
                for (var i = 0; i < parts.length; i++) sec = sec * 60 + parseFloat(parts[i]);
                return sec;
            }
            for (var b = 0; b < blocks.length; b++) {
                var lines = blocks[b].split('\n');
                for (var l = 0; l < lines.length; l++) {
                    var m = timeRe.exec(lines[l]);
                    if (!m) continue;
                    var body = lines.slice(l + 1).join('\n')
                        .replace(/<[^>]+>/g, '')
                        .replace(/\{\\[^}]*\}/g, '')
                        .replace(/[ \t]+/g, ' ')
                        .trim();
                    var start = toSec(m[1]), end = toSec(m[2]);
                    if (body && end > start) cues.push({ start: start, end: end, text: body });
                    break;
                }
            }
            cues.sort(function (a, c) { return a.start - c.start; });
            return cues;
        },

        /**
         * Save export content to file
         */
        saveFile: function (content, filename, format, fullPathOverride) {
            // A path chosen in the save dialog wins; otherwise write to the output/ folder
            if (isNode && fs && path && fullPathOverride) {
                try {
                    fs.writeFileSync(fullPathOverride, content, 'utf8');
                    return { success: true, path: fullPathOverride };
                } catch (eOv) {
                    return { success: false, error: eOv.message };
                }
            }
            if (isNode && fs && path) {
                try {
                    var bridgePaths = window.SE_Bridge ? window.SE_Bridge.getPaths() : null;
                    var outputDir = bridgePaths ? bridgePaths.outputDir : path.resolve('./output');
                    if (!fs.existsSync(outputDir)) {
                        fs.mkdirSync(outputDir, { recursive: true });
                    }
                    var fullPath = path.join(outputDir, filename);
                    fs.writeFileSync(fullPath, content, 'utf8');
                    return { success: true, path: fullPath };
                } catch (e) {
                    console.warn("Node file write failed, falling back to browser download:", e);
                }
            }

            // Fallback: Browser file download
            try {
                var mime = "text/plain";
                if (format === "json") mime = "application/json";
                if (format === "vtt") mime = "text/vtt";
                if (format === "srt") mime = "application/x-subrip";

                var blob = new Blob([content], { type: mime + ";charset=utf-8" });
                var url = URL.createObjectURL(blob);
                var a = document.createElement("a");
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                return { success: true, path: filename };
            } catch (err) {
                return { success: false, error: err.message };
            }
        }
    };

    window.SE_Exporter = Exporter;

})(window);
