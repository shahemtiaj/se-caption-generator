/**
 * SE Caption Generator - Smart Caption Segmentation Engine
 *
 * Splits a speech transcript into caption chunks that respect:
 *   - per-caption limits (characters, words, duration)
 *   - per-line limits (characters per line, words per line, max lines)
 *   - natural speech rhythm (sentence ends, pauses, punctuation, phrase breaks)
 * and lays each caption out into 1-3 lines using a chosen line-break style.
 *
 * Character counts use visible characters (grapheme clusters), so Bangla,
 * Hindi and other scripts with combining marks are counted the way they look.
 */

(function (window) {
    'use strict';

    // Sentence end: . ! ? plus Bangla/Hindi danda, Arabic and CJK marks (optionally followed by quotes/brackets)
    var SENTENCE_END = /[.!?।॥؟。！？…]["'”’)\]]*$/;
    // Soft break: comma, semicolon, colon, dashes (incl. Arabic/CJK comma)
    var SOFT_BREAK = /[,;:،、–—-]["'”’)\]]*$/;

    // Words a caption should not end on ("...make money in" / "property on the way out").
    // Moving them to the next caption keeps phrases together, like a human subtitler would.
    var WEAK_END = {};
    ('a an the and or but nor so yet of to in on at by for with from into onto upon about over under ' +
     'than as that which who whom whose if because when while where whether until unless ' +
     'my your his her its our their this these those i we you he she they it\'s i\'m we\'re you\'re ' +
     'is are was were be been am will would can could should has have had do does did not very just ' +
     'de la le les el los las un una une des du et y o e da do em no na und der die das ein eine zu von mit ' +
     'এবং আর কিন্তু তবে যে বা অথবা কারণ যদি তাই और लेकिन कि या अगर क्योंकि तो').split(' ')
        .forEach(function (w) { if (w) WEAK_END[w] = true; });
    // Good words to START a new line with (conjunctions / prepositions)
    var BREAK_BEFORE = /^(and|but|or|so|that|which|who|with|for|to|in|on|at|of|from|by|as|because|when|while|if|then|than|এবং|আর|কিন্তু|তবে|যে|বা|অথবা|কারণ|যদি)$/i;
    // Bad words to END a line with (articles, possessives, short prepositions)
    var WEAK_LINE_END = /^(a|an|the|my|your|our|his|her|their|its|this|these|those|to|of|in|on|at|for|and|or|but|with|from|by)$/i;

    // Leading/trailing punctuation sets for the punctuation modes
    var EDGE_BASIC = /^[.,;:।॥،、。]+|[.,;:।॥،、。]+$/g;
    var EDGE_ALL = /^[\s"'“”‘’()\[\]{}.,;:!?¿¡…।॥،؟、。！？–—*_~-]+|[\s"'“”‘’()\[\]{}.,;:!?¿¡…।॥،؟、。！？–—*_~-]+$/g;

    // ---------------------------------------------------------------
    // Visible character counting
    // ---------------------------------------------------------------
    var _graphemeSegmenter = null;
    try {
        if (typeof Intl !== 'undefined' && Intl.Segmenter) {
            _graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
        }
    } catch (eSeg) { _graphemeSegmenter = null; }

    // Combining marks (Latin, Devanagari, Bengali, Arabic) + zero-width joiners
    var COMBINING = /[̀-ͯؐ-ًؚ-ٰٟऀ-ःऺ-ॏ॑-ॗॢॣঁ-ঃ়া-্ৗৢৣ‌‍️]/g;

    function textLength(str) {
        if (!str) return 0;
        if (_graphemeSegmenter) {
            try { return Array.from(_graphemeSegmenter.segment(str)).length; } catch (eG) {}
        }
        return Array.from(String(str).replace(COMBINING, '')).length;
    }

    function num(v, def, min, max) {
        var n = Number(v);
        if (v === null || v === undefined || v === '' || !isFinite(n)) n = def;
        if (min !== undefined && n < min) n = min;
        if (max !== undefined && n > max) n = max;
        return n;
    }

    function disp(w) {
        return (w.display !== undefined && w.display !== null) ? w.display : w.word;
    }

    function joinDisp(words) {
        return words.map(disp).join(' ');
    }

    var SegmentationEngine = {
        // Default filler list ("like" is not included: it is usually a real word)
        DEFAULT_FILLERS: "um, uh, uhm, umm, er, erm, ah, hmm, mm, mhm",

        /** Parse a comma/newline separated list into lowercase token arrays (phrases allowed) */
        parseWordList: function (list) {
            if (!list) return [];
            var items = String(list).split(/[,\n;]+/);
            var out = [];
            for (var i = 0; i < items.length; i++) {
                var item = items[i].trim().toLowerCase();
                if (!item) continue;
                // A trailing * means "starts with" (e.g. damn* matches damned, damnit)
                var toks = item.split(/\s+/).map(function (t) {
                    var core = t.replace(EDGE_ALL, '');
                    return core ? core + (/\*$/.test(t) ? '*' : '') : '';
                }).filter(Boolean);
                if (toks.length) out.push(toks);
            }
            // Longest phrases first so "you know" wins over "you"
            out.sort(function (a, b) { return b.length - a.length; });
            return out;
        },

        _tokMatch: function (tok, core) {
            if (!core) return false;
            if (tok.charAt(tok.length - 1) === '*') return core.indexOf(tok.slice(0, -1)) === 0;
            return tok === core;
        },

        _core: function (word) {
            return String(word || '').toLowerCase().replace(EDGE_ALL, '');
        },

        textLength: textLength,

        /**
         * Clean and filter words based on advanced user settings
         */
        filterWords: function (words, options) {
            if (!words || words.length === 0) return [];
            var opts = options || {};
            var result = [];

            var removeFillers = !!opts.removeFillerWords && !opts.preserveSpeakerWording;
            var removeRepeats = !!opts.removeRepeatedWords && !opts.preserveSpeakerWording;
            var fillers = removeFillers
                ? this.parseWordList((opts.fillerWords !== undefined && opts.fillerWords !== null) ? opts.fillerWords : this.DEFAULT_FILLERS)
                : [];

            var lastWordClean = "";

            for (var i = 0; i < words.length; i++) {
                var wObj = words[i];
                var raw = (wObj.word || "").trim();
                if (!raw) continue;

                var coreWord = this._core(raw);

                // Filler words and filler phrases ("you know", "i mean")
                if (fillers.length) {
                    var skip = 0;
                    for (var f = 0; f < fillers.length && !skip; f++) {
                        var phrase = fillers[f];
                        if (i + phrase.length > words.length) continue;
                        var match = true;
                        for (var pi = 0; pi < phrase.length; pi++) {
                            if (!this._tokMatch(phrase[pi], this._core(words[i + pi].word))) { match = false; break; }
                        }
                        if (match) skip = phrase.length;
                    }
                    if (skip) {
                        // Keep sentence-ending punctuation that was attached to a removed filler
                        var lastRemoved = (words[i + skip - 1].word || "").trim();
                        if (result.length && SENTENCE_END.test(lastRemoved) && !SENTENCE_END.test(result[result.length - 1].word)) {
                            result[result.length - 1].word = result[result.length - 1].word.replace(/[,;:]+$/, '') + lastRemoved.slice(-1);
                        }
                        i += skip - 1;
                        continue;
                    }
                }

                // Repeated word ("the the" -> "the")
                if (removeRepeats && coreWord && coreWord === lastWordClean) continue;

                lastWordClean = coreWord;
                result.push({ word: raw, start: wObj.start, end: wObj.end });
            }

            return result;
        },

        /**
         * Apply sentence capitalization, punctuation mode and text case per word.
         * The original word is kept in .word (used for sentence/pause logic);
         * the on-screen text goes in .display.
         */
        applyTextTransforms: function (words, opts) {
            var caseMode = opts.textCase || 'as_spoken';
            var punctMode = opts.punctuationMode || 'keep';
            var censorList = opts.censorEnabled ? this.parseWordList(opts.censorWords) : [];
            var out = [];
            var sentenceStart = true;

            for (var i = 0; i < words.length; i++) {
                var w = words[i];
                var d = w.word;

                if (caseMode === 'as_spoken' && opts.capitalizeSentences && sentenceStart) {
                    d = this._upperFirst(d);
                }
                sentenceStart = SENTENCE_END.test(w.word);

                if (punctMode === 'basic') {
                    d = d.replace(/\.{2,}$/, '').replace(EDGE_BASIC, '');
                } else if (punctMode === 'none') {
                    d = d.replace(EDGE_ALL, '');
                }

                if (caseMode === 'upper') {
                    d = d.toUpperCase();
                } else if (caseMode === 'lower') {
                    d = d.toLowerCase();
                } else if (caseMode === 'title') {
                    d = this._upperFirst(d.toLowerCase());
                }

                if (censorList.length && this._isCensored(this._core(w.word), censorList)) {
                    d = this._mask(d, opts.censorStyle || 'first');
                }

                if (!d) continue; // punctuation-only token removed
                out.push({ word: w.word, display: d, start: w.start, end: w.end });
            }
            return out;
        },

        /** Censor match: exact word, or prefix when the list item ends with * (e.g. "damn*") */
        _isCensored: function (core, list) {
            if (!core) return false;
            for (var i = 0; i < list.length; i++) {
                if (list[i].length !== 1) continue;
                if (this._tokMatch(list[i][0], core)) return true;
            }
            return false;
        },

        _mask: function (d, style) {
            var m = /^([^\w\u0980-\u09FF\u0900-\u097F]*)(.*?)([^\w\u0980-\u09FF\u0900-\u097F]*)$/.exec(d);
            if (!m) return d;
            var chars = Array.from(m[2]);
            if (!chars.length) return d;
            var masked;
            if (style === 'full') {
                masked = chars.map(function () { return '*'; }).join('');
            } else if (style === 'grawlix') {
                var g = '#$%&@!';
                masked = chars.map(function (c, idx) { return g.charAt(idx % g.length); }).join('');
            } else if (style === 'bleep') {
                masked = '[bleep]';
            } else {
                masked = chars[0] + chars.slice(1).map(function () { return '*'; }).join('');
            }
            return m[1] + masked + m[3];
        },

        _upperFirst: function (s) {
            return s.replace(/^([^A-Za-zÀ-ɏͰ-ϿЀ-ӿ]*)([A-Za-zÀ-ɏͰ-ϿЀ-ӿ])/, function (m, pre, ch) {
                return pre + ch.toUpperCase();
            });
        },

        /**
         * Spacing cleanup for display text (keeps line breaks intact)
         */
        formatText: function (text, options) {
            if (!text) return "";
            var opts = options || {};
            var res = String(text).replace(/^[ \t]+|[ \t]+$/gm, '');

            if (opts.normalizePunctuation) {
                res = res.replace(/[ \t]+([.,!?:;।])/g, '$1');      // no space before punctuation
                res = res.replace(/[ \t]{2,}/g, ' ');                     // collapse double spaces
                res = res.replace(/,{2,}/g, ',');
                res = res.replace(/\.{4,}/g, '...');
            }
            return res;
        },

        // -----------------------------------------------------------
        // Line rules
        // -----------------------------------------------------------

        /** Does this list of display words fit on ONE line? */
        lineFits: function (dispWords, opts) {
            if (dispWords.length <= 1) return true; // a single word always gets its own line
            if (opts.maxWordsPerLine > 0 && dispWords.length > opts.maxWordsPerLine) return false;
            if (opts.maxCharsPerLine > 0 && textLength(dispWords.join(' ')) > opts.maxCharsPerLine) return false;
            return true;
        },

        /** Fewest lines needed for these display words under the per-line limits */
        minLinesNeeded: function (dispWords, opts) {
            if (dispWords.length === 0) return 0;
            var lines = 1;
            var cur = [];
            for (var i = 0; i < dispWords.length; i++) {
                var cand = cur.concat([dispWords[i]]);
                if (cur.length > 0 && !this.lineFits(cand, opts)) {
                    lines++;
                    cur = [dispWords[i]];
                } else {
                    cur = cand;
                }
            }
            return lines;
        },

        /** Does a chunk of word objects fit in ONE caption? (text limits only, not duration) */
        fitsCaption: function (wordObjs, opts) {
            if (wordObjs.length <= 1) return true;
            var d = wordObjs.map(disp);
            if (opts.maxWords > 0 && d.length > opts.maxWords) return false;
            if (opts.maxChars > 0 && textLength(d.join(' ')) > opts.maxChars) return false;
            return this.minLinesNeeded(d, opts) <= opts.maxLines;
        },

        _fitsWithDuration: function (wordObjs, opts) {
            if (wordObjs.length <= 1) return true;
            var dur = wordObjs[wordObjs.length - 1].end - wordObjs[0].start;
            return dur <= opts.maxDurationSec && this.fitsCaption(wordObjs, opts);
        },

        /**
         * Lay out one caption into lines. Returns text with "\n" between lines.
         *  lineBreakMode:
         *   'balanced' - split into the allowed number of lines with even lengths
         *   'auto'     - use as few lines as the per-line limits allow, then balance
         *   'top'      - top line longer (fill the first line)
         *   'bottom'   - bottom line longer (pyramid)
         */
        layoutLines: function (wordObjs, opts) {
            var d = wordObjs.map(disp);
            var orig = wordObjs.map(function (w) { return w.word; });
            var n = d.length;
            if (n === 0) return "";

            var L = opts.maxLines;
            var mode = opts.lineBreakMode || 'balanced';
            var need = this.minLinesNeeded(d, opts);
            var k;

            if (L <= 1) {
                k = need;
            } else if (mode === 'auto') {
                k = need;
            } else {
                k = (n <= 3) ? need : Math.max(need, Math.min(L, Math.floor(n / 2)));
            }
            k = Math.max(1, Math.min(k, n));

            if (k === 1) return d.join(' ');

            var best = null;
            if (k <= 3) {
                best = this._bestPartition(d, orig, k, mode, opts);
            }
            if (!best) {
                best = this._greedyPartition(d, opts);
            }
            return best.map(function (range) {
                return d.slice(range[0], range[1]).join(' ');
            }).join("\n");
        },

        _bestPartition: function (d, orig, k, mode, opts) {
            var n = d.length;
            var self = this;
            var best = null;
            var bestCost = Infinity;

            function consider(parts) {
                for (var p = 0; p < parts.length; p++) {
                    if (!self.lineFits(d.slice(parts[p][0], parts[p][1]), opts)) return;
                }
                var c = self._partitionCost(d, orig, parts, mode);
                if (c < bestCost) {
                    bestCost = c;
                    best = parts;
                }
            }

            if (k === 2) {
                for (var a = 1; a < n; a++) consider([[0, a], [a, n]]);
            } else if (k === 3) {
                for (var a3 = 1; a3 < n - 1; a3++) {
                    for (var b3 = a3 + 1; b3 < n; b3++) consider([[0, a3], [a3, b3], [b3, n]]);
                }
            }
            return best;
        },

        _partitionCost: function (d, orig, parts, mode) {
            var n = d.length;
            var lens = parts.map(function (r) { return textLength(d.slice(r[0], r[1]).join(' ')); });
            var total = 0;
            for (var t = 0; t < lens.length; t++) total += lens[t];
            var mean = total / lens.length;
            var balanceWeight = (mode === 'top' || mode === 'bottom') ? 0.5 : 1;
            var cost = 0;

            for (var i = 0; i < parts.length; i++) {
                cost += Math.abs(lens[i] - mean) * balanceWeight;

                // One-word lines look like orphans
                if (parts[i][1] - parts[i][0] === 1 && n >= 4) cost += 25;

                if (i < parts.length - 1) {
                    var diff = lens[i + 1] - lens[i];
                    if (mode === 'top' && diff > 0) cost += diff * 2;
                    if (mode === 'bottom' && diff < 0) cost += -diff * 2;

                    var lastOrig = orig[parts[i][1] - 1] || "";
                    var nextOrig = (orig[parts[i][1]] || "").replace(EDGE_ALL, '');
                    var lastCore = lastOrig.replace(EDGE_ALL, '');

                    if (SENTENCE_END.test(lastOrig)) cost -= 20;
                    else if (SOFT_BREAK.test(lastOrig)) cost -= 15;
                    if (BREAK_BEFORE.test(nextOrig)) cost -= 6;
                    if (WEAK_LINE_END.test(lastCore) && !SOFT_BREAK.test(lastOrig)) cost += 8;
                }
            }
            return cost;
        },

        _greedyPartition: function (d, opts) {
            var parts = [];
            var startIdx = 0;
            for (var i = 1; i <= d.length; i++) {
                if (i === d.length || !this.lineFits(d.slice(startIdx, i + 1), opts)) {
                    parts.push([startIdx, i]);
                    startIdx = i;
                }
            }
            return parts;
        },

        /** Merge user settings with defaults and sanitize all numbers */
        resolveOptions: function (config) {
            var opts = Object.assign({
                maxChars: 32,
                maxWords: 6,
                minDurationSec: 0.4,
                maxDurationSec: 2.5,
                minPauseSec: 0.3,
                keepStructureConsistent: true,
                maxLines: 2,
                maxCharsPerLine: 0,
                maxWordsPerLine: 0,
                lineBreakMode: 'balanced',
                textCase: 'as_spoken',
                punctuationMode: 'keep',
                removeFillerWords: true,
                normalizePunctuation: true,
                capitalizeSentences: true,
                removeRepeatedWords: true,
                preserveSpeakerWording: false
            }, config || {});

            // Sanitize numbers coming from the UI (empty inputs, NaN, out of range)
            opts.maxChars = num(opts.maxChars, 32, 0, 500);
            opts.maxWords = num(opts.maxWords, 6, 0, 100);
            opts.maxLines = Math.round(num(opts.maxLines, 2, 1, 3));
            opts.maxCharsPerLine = num(opts.maxCharsPerLine, 0, 0, 200);
            opts.maxWordsPerLine = num(opts.maxWordsPerLine, 0, 0, 50);
            opts.minDurationSec = num(opts.minDurationSec, 0.4, 0, 10);
            opts.maxDurationSec = num(opts.maxDurationSec, 2.5, 0.2, 60);
            opts.minPauseSec = num(opts.minPauseSec, 0.3, 0.02, 5);
            return opts;
        },

        /**
         * Re-layout an existing caption's words into lines (used by the review list
         * after merge/split). words: [{word, ...}] with on-screen text in .word
         */
        relayout: function (words, config) {
            var opts = this.resolveOptions(config);
            var objs = (words || []).map(function (w) { return { word: w.word, display: w.word }; });
            return this.formatText(this.layoutLines(objs, opts), opts);
        },

        /**
         * Main Segmentation Routine
         *
         * @param {Object} transcript Normalized transcript from SE_Normalizer
         * @param {Object} config User settings:
         *   - maxChars, maxWords            per caption (0 = no limit)
         *   - maxLines                      1-3
         *   - maxCharsPerLine, maxWordsPerLine   per line (0 = no limit)
         *   - lineBreakMode                 'balanced' | 'auto' | 'top' | 'bottom'
         *   - minDurationSec, maxDurationSec, minPauseSec
         *   - keepStructureConsistent
         *   - textCase                      'as_spoken' | 'upper' | 'lower' | 'title'
         *   - punctuationMode               'keep' | 'basic' | 'none'
         *   - removeFillerWords, normalizePunctuation, capitalizeSentences,
         *     removeRepeatedWords, preserveSpeakerWording
         */
        segment: function (transcript, config) {
            var opts = this.resolveOptions(config);

            if (!transcript || !transcript.segments || transcript.segments.length === 0) {
                return [];
            }

            // 1. Collect all words in chronological order
            var allWords = [];
            for (var s = 0; s < transcript.segments.length; s++) {
                var seg = transcript.segments[s];
                if (seg.words && seg.words.length > 0) {
                    for (var w = 0; w < seg.words.length; w++) {
                        allWords.push(seg.words[w]);
                    }
                }
            }

            allWords = this.filterWords(allWords, opts);
            allWords = this.applyTextTransforms(allWords, opts);
            if (allWords.length === 0) return [];

            // 2. Sentences: split on sentence punctuation or long pauses
            var sentences = [];
            var currentSentence = [];
            for (var i = 0; i < allWords.length; i++) {
                var curWord = allWords[i];
                var nextWord = (i + 1 < allWords.length) ? allWords[i + 1] : null;
                currentSentence.push(curWord);

                var isEndOfSentence = SENTENCE_END.test(curWord.word);
                var isLongPause = nextWord ? ((nextWord.start - curWord.end) >= opts.minPauseSec) : true;

                if (isEndOfSentence || isLongPause) {
                    sentences.push(currentSentence);
                    currentSentence = [];
                }
            }
            if (currentSentence.length > 0) sentences.push(currentSentence);

            // 3. Chunk each sentence into captions
            var rawCaptions = [];
            for (var si = 0; si < sentences.length; si++) {
                var chunks = this.segmentSentence(sentences[si], opts);
                for (var ci = 0; ci < chunks.length; ci++) rawCaptions.push(chunks[ci]);
            }

            // 4. Layout + timing polish
            var resultCaptions = [];
            for (var k = 0; k < rawCaptions.length; k++) {
                var cap = rawCaptions[k];
                if (!cap.words || cap.words.length === 0) continue;

                var lineText = this.formatText(this.layoutLines(cap.words, opts), opts);
                var plainText = this.formatText(joinDisp(cap.words), opts);

                var startTime = cap.words[0].start;
                var endTime = cap.words[cap.words.length - 1].end;

                if (endTime - startTime < opts.minDurationSec) {
                    endTime = startTime + opts.minDurationSec;
                }

                if (k + 1 < rawCaptions.length && rawCaptions[k + 1].words && rawCaptions[k + 1].words.length > 0) {
                    var nextStart = rawCaptions[k + 1].words[0].start;
                    if (endTime > nextStart) {
                        endTime = Math.max(startTime + 0.1, nextStart - 0.02);
                    }
                }

                resultCaptions.push({
                    index: resultCaptions.length + 1,
                    text: lineText,
                    textPlain: plainText,
                    lineCount: lineText.split("\n").length,
                    start: parseFloat(startTime.toFixed(3)),
                    end: parseFloat(endTime.toFixed(3)),
                    duration: parseFloat((endTime - startTime).toFixed(3)),
                    // On-screen word text (matches the caption text, used for word highlighting)
                    words: cap.words.map(function (wo) {
                        return { word: disp(wo), original: wo.word, start: wo.start, end: wo.end };
                    })
                });
            }

            return resultCaptions;
        },

        /**
         * Segment a single sentence into caption chunks
         */
        segmentSentence: function (words, opts) {
            if (words.length === 0) return [];

            if (this._fitsWithDuration(words, opts)) {
                return [{ words: words }];
            }

            try {
                return this.segmentOptimal(words, opts, !!opts.keepStructureConsistent);
            } catch (e) {
                var chunks = opts.keepStructureConsistent
                    ? this.segmentBalancedChunks(words, opts)
                    : this.segmentGreedyChunks(words, opts);
                return this._fixWeakEndings(this._mergeOrphans(chunks, opts), opts);
            }
        },

        /**
         * Pick the break points for a whole sentence at once (dynamic programming),
         * the way a subtitler would: as few captions as the limits allow, breaks after
         * commas and small pauses, never ending a caption on "in / to / the / my...",
         * no one-word captions, and (Consistent Structure) captions of similar length.
         * Every caption still respects all character, word, line and duration limits.
         */
        segmentOptimal: function (words, opts, balanced) {
            var n = words.length;
            var self = this;
            var MAX_SPAN = 60;
            var L = opts.maxLines;
            var capChars = opts.maxChars > 0 ? opts.maxChars : Infinity;
            if (opts.maxCharsPerLine > 0) capChars = Math.min(capChars, opts.maxCharsPerLine * L + (L - 1));
            var capWords = opts.maxWords > 0 ? opts.maxWords : Infinity;
            if (opts.maxWordsPerLine > 0) capWords = Math.min(capWords, opts.maxWordsPerLine * L);

            var d = words.map(disp);
            var lenCache = {};
            function len(i, j) {
                var k = i + ':' + j;
                if (lenCache[k] === undefined) lenCache[k] = textLength(d.slice(i, j).join(' '));
                return lenCache[k];
            }
            var fitCache = {};
            function fits(i, j) {
                if (j - i <= 1) return true;
                var k = i + ':' + j;
                if (fitCache[k] === undefined) fitCache[k] = self._fitsWithDuration(words.slice(i, j), opts);
                return fitCache[k];
            }
            function fill(i, j) {
                var f = 0, any = false;
                if (isFinite(capChars)) { f = Math.max(f, len(i, j) / capChars); any = true; }
                if (isFinite(capWords)) { f = Math.max(f, (j - i) / capWords); any = true; }
                var dur = words[j - 1].end - words[i].start;
                if (opts.maxDurationSec > 0) { f = Math.max(f, dur / opts.maxDurationSec); any = true; }
                return any ? Math.min(1, f) : 1;
            }
            // Quality of breaking after word k (the next caption starts at k + 1)
            function breakCost(k) {
                if (k >= n - 1) return 0;
                var c = 0;
                var here = String(words[k].word || '');
                var next = String(words[k + 1].word || '');
                var nextCore = next.replace(EDGE_ALL, '');
                if (SOFT_BREAK.test(here)) c -= 50;                        // after a comma / dash
                var gap = words[k + 1].start - words[k].end;
                if (gap >= opts.minPauseSec) c -= 30;                      // breath pause
                else if (gap >= 0.2) c -= 12;
                if (self._isWeakEnd(words[k])) c += 45;                    // "...make money in"
                if (BREAK_BEFORE.test(nextCore)) c -= 10;                  // next starts a phrase: "| and", "| for"
                if (k + 1 < n - 1 && /[,;:.!?…،、।]["'”’)\]]*$/.test(next)) c += 45;   // "| out, waiting" strands a clause tail
                if (/\d/.test(here) && !SOFT_BREAK.test(here) && !SENTENCE_END.test(here)) c += 30;  // "10 to 20 | years"
                return c;
            }

            // Pass 1: fewest captions possible (sets the target length for balancing)
            var minCount = [0];
            for (var j1 = 1; j1 <= n; j1++) {
                minCount[j1] = Infinity;
                for (var i1 = Math.max(0, j1 - MAX_SPAN); i1 < j1; i1++) {
                    if (minCount[i1] + 1 < minCount[j1] && fits(i1, j1)) minCount[j1] = minCount[i1] + 1;
                }
            }
            var target = len(0, n) / Math.max(1, minCount[n]);

            // Pass 2: best overall break points
            var best = [0], from = [-1];
            for (var j = 1; j <= n; j++) {
                best[j] = Infinity;
                from[j] = j - 1;
                for (var i = Math.max(0, j - MAX_SPAN); i < j; i++) {
                    if (best[i] === Infinity || !fits(i, j)) continue;
                    var cost = best[i] + 70 + breakCost(j - 1);
                    if (j - i === 1 && n > 1) cost += 60;                     // one-word caption
                    if (balanced) {
                        var dev = (len(i, j) - target) / Math.max(4, target);
                        cost += 45 * dev * dev;
                    } else {
                        var gapFill = 1 - fill(i, j);
                        cost += 25 * gapFill * gapFill;
                    }
                    if (cost < best[j]) { best[j] = cost; from[j] = i; }
                }
                if (best[j] === Infinity) { best[j] = best[j - 1] + 200; from[j] = j - 1; }  // over-long single word
            }

            var chunks = [];
            var end = n;
            while (end > 0) {
                var start = from[end];
                chunks.unshift({ words: words.slice(start, end) });
                end = start;
            }
            return chunks;
        },

        _isWeakEnd: function (wordObj) {
            var raw = String(wordObj.word || '');
            if (/[,;:.!?…،、।]["'”’)\]]*$/.test(raw)) return false;      // punctuation is a real boundary
            var core = raw.toLowerCase().replace(/[’]/g, "'").replace(/^["'“‘(\[]+|["'”’)\]]+$/g, '');
            return !!WEAK_END[core];
        },

        /** Move weak trailing words (in, to, the, my...) to the start of the next caption when it fits */
        _fixWeakEndings: function (chunks, opts) {
            for (var i = 0; i < chunks.length - 1; i++) {
                var moved = 0;
                while (moved < 2) {
                    var cur = chunks[i].words, next = chunks[i + 1].words;
                    if (cur.length < 3) break;                               // keep at least 2 words behind
                    var last = cur[cur.length - 1];
                    if (!this._isWeakEnd(last)) break;
                    var candidate = [last].concat(next);
                    if (!this._fitsWithDuration(candidate, opts)) break;
                    chunks[i] = { words: cur.slice(0, -1) };
                    chunks[i + 1] = { words: candidate };
                    moved++;
                }
            }
            return chunks;
        },

        /**
         * Consistent Structure: divide the sentence into N evenly sized chunks,
         * preferring breaks at punctuation and pauses, never exceeding any limit.
         */
        segmentBalancedChunks: function (words, opts) {
            var totalWords = words.length;
            var totalChars = textLength(joinDisp(words));
            var totalDuration = words[words.length - 1].end - words[0].start;
            var L = opts.maxLines;

            // Effective capacity of one caption (caption limits AND line limits)
            var capChars = opts.maxChars > 0 ? opts.maxChars : Infinity;
            if (opts.maxCharsPerLine > 0) capChars = Math.min(capChars, opts.maxCharsPerLine * L + (L - 1));
            var capWords = opts.maxWords > 0 ? opts.maxWords : Infinity;
            if (opts.maxWordsPerLine > 0) capWords = Math.min(capWords, opts.maxWordsPerLine * L);

            var targetByChars = isFinite(capChars) ? Math.ceil(totalChars / (capChars * 0.85)) : 1;
            var targetByWords = isFinite(capWords) ? Math.ceil(totalWords / (capWords * 0.85)) : 1;
            var targetByDuration = Math.ceil(totalDuration / opts.maxDurationSec);

            var numChunks = Math.max(2, targetByChars, targetByWords, targetByDuration);
            var wordsPerChunkApprox = Math.max(1, Math.round(totalWords / numChunks));

            var chunks = [];
            var curChunk = [];

            for (var i = 0; i < words.length; i++) {
                var w = words[i];
                var nextW = (i + 1 < words.length) ? words[i + 1] : null;

                // Hard limit: close the current chunk BEFORE it would overflow
                if (curChunk.length > 0 && !this._fitsWithDuration(curChunk.concat([w]), opts)) {
                    chunks.push({ words: curChunk });
                    curChunk = [];
                }
                curChunk.push(w);

                var isPunctuationBreak = SOFT_BREAK.test(w.word);
                var isPauseBreak = nextW ? ((nextW.start - w.end) >= opts.minPauseSec) : false;
                var isNearTarget = (curChunk.length >= wordsPerChunkApprox);

                var shouldBreak = (isNearTarget && (isPunctuationBreak || isPauseBreak)) ||
                                  (curChunk.length >= wordsPerChunkApprox + 2);

                // Don't leave a single dangling word for the next chunk if it can join this one
                var remainingWords = words.length - (i + 1);
                if (shouldBreak && remainingWords === 1 &&
                    this._fitsWithDuration(curChunk.concat([words[i + 1]]), opts)) {
                    shouldBreak = false;
                }

                if (shouldBreak) {
                    chunks.push({ words: curChunk });
                    curChunk = [];
                }
            }
            if (curChunk.length > 0) chunks.push({ words: curChunk });

            return chunks;
        },

        /**
         * Greedy: fill each caption as far as the limits allow, breaking early at pauses/punctuation
         */
        segmentGreedyChunks: function (words, opts) {
            var chunks = [];
            var curChunk = [];

            for (var i = 0; i < words.length; i++) {
                var w = words[i];
                var nextW = (i + 1 < words.length) ? words[i + 1] : null;

                if (curChunk.length > 0 && !this._fitsWithDuration(curChunk.concat([w]), opts)) {
                    chunks.push({ words: curChunk });
                    curChunk = [];
                }
                curChunk.push(w);

                var isNaturalPause = nextW ? ((nextW.start - w.end) >= opts.minPauseSec) : false;
                var hasPunctuation = SOFT_BREAK.test(w.word);

                if (isNaturalPause || (hasPunctuation && curChunk.length >= 3)) {
                    chunks.push({ words: curChunk });
                    curChunk = [];
                }
            }
            if (curChunk.length > 0) chunks.push({ words: curChunk });

            return chunks;
        },

        /** Merge single-word chunks into the previous chunk when everything still fits */
        _mergeOrphans: function (chunks, opts) {
            var out = [];
            for (var i = 0; i < chunks.length; i++) {
                var c = chunks[i];
                if (out.length > 0 && c.words.length === 1) {
                    var merged = out[out.length - 1].words.concat(c.words);
                    if (this._fitsWithDuration(merged, opts)) {
                        out[out.length - 1] = { words: merged };
                        continue;
                    }
                    // Can't merge: borrow the last word of the previous chunk instead
                    var prevWords = out[out.length - 1].words;
                    if (prevWords.length >= 3) {
                        var borrowed = [prevWords[prevWords.length - 1]].concat(c.words);
                        if (this._fitsWithDuration(borrowed, opts)) {
                            out[out.length - 1] = { words: prevWords.slice(0, -1) };
                            out.push({ words: borrowed });
                            continue;
                        }
                    }
                }
                out.push(c);
            }
            return out;
        }
    };

    window.SE_SegmentationEngine = SegmentationEngine;

})(window);
