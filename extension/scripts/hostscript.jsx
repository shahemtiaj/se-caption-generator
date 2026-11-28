/**
 * SE Caption Generator - ExtendScript Host Script for Adobe After Effects
 * Version 1.0.0
 * 
 * Handles interaction with After Effects compositions, footage items,
 * and generation of frame-accurate editable caption text layers with
 * native AE defaults, custom typography, positioning, background boxes,
 * and word highlighting.
 */

(function () {
    // Utility: Safe string trim compatible with ExtendScript (ES3)
    function safeTrim(value) {
        if (value === null || value === undefined) {
            return "";
        }
        return String(value)
            .replace(/^\s+/, "")
            .replace(/\s+$/, "");
    }

    // Utility: Safe caption text sanitization (does not mutate original)
    function safeCaptionText(value) {
        if (value === null || value === undefined) {
            return "";
        }
        return String(value)
            .replace(/^\s+/, "")
            .replace(/\s+$/, "");
    }

    // Utility: Convert object to JSON string (ExtendScript compatible)
    function toJson(obj) {
        if (obj === null) return "null";
        if (obj === undefined) return "undefined";
        if (typeof obj === "string") {
            return '"' + obj.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t") + '"';
        }
        if (typeof obj === "number" || typeof obj === "boolean") return String(obj);
        if (obj instanceof Array) {
            var items = [];
            for (var i = 0; i < obj.length; i++) {
                items.push(toJson(obj[i]));
            }
            return "[" + items.join(",") + "]";
        }
        if (typeof obj === "object") {
            var pairs = [];
            for (var key in obj) {
                if (obj.hasOwnProperty(key)) {
                    pairs.push('"' + key + '":' + toJson(obj[key]));
                }
            }
            return "{" + pairs.join(",") + "}";
        }
        return '""';
    }

    // Utility: Hex color (#RRGGBB) to [R, G, B] normalized 0.0 - 1.0
    function hexToRgb(hex) {
        if (!hex) return [1, 1, 1];
        hex = hex.replace("#", "");
        if (hex.length === 3) {
            hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
        }
        if (hex.length !== 6) return [1, 1, 1];
        var r = parseInt(hex.substring(0, 2), 16) / 255.0;
        var g = parseInt(hex.substring(2, 4), 16) / 255.0;
        var b = parseInt(hex.substring(4, 6), 16) / 255.0;
        return [r, g, b];
    }

    // Utility: [R, G, B] normalized 0.0 - 1.0 to Hex color (#RRGGBB)
    function rgbToHex(rgb) {
        if (!rgb || rgb.length < 3) return "#FFFFFF";
        var r = Math.round(Math.max(0, Math.min(1, rgb[0])) * 255).toString(16);
        var g = Math.round(Math.max(0, Math.min(1, rgb[1])) * 255).toString(16);
        var b = Math.round(Math.max(0, Math.min(1, rgb[2])) * 255).toString(16);
        if (r.length === 1) r = "0" + r;
        if (g.length === 1) g = "0" + g;
        if (b.length === 1) b = "0" + b;
        return ("#" + r + g + b).toUpperCase();
    }

    /**
     * Designated ping function for host connection verification
     */
    $.global.seCaptionGeneratorPing = function () {
        return "SE_CAPTION_GENERATOR_AE_OK";
    };

    /**
     * Test connection to Adobe After Effects
     */
    $.global.SE_checkAEConnection = function () {
        try {
            var version = app.version || "Unknown";
            var projectName = (app.project && app.project.file) ? (app.project.file.displayName || decodeURI(app.project.file.name)) : "Unsaved Project";
            var hasActiveComp = !!(app.project && app.project.activeItem && (app.project.activeItem instanceof CompItem));
            
            return toJson({
                ok: true,
                status: "ok",
                app: "Adobe After Effects",
                appVersion: version,
                version: version,
                projectName: projectName,
                hasActiveComp: hasActiveComp
            });
        } catch (e) {
            return toJson({
                ok: false,
                status: "error",
                app: "Adobe After Effects",
                error: e.toString(),
                message: e.toString()
            });
        }
    };

    /**
     * Get available fonts from After Effects environment.
     * Uses app.fonts.allFonts (AE 24.0+) or app.fonts collection.
     */
    $.global.SE_getAvailableFonts = function () {
        try {
            var fontsSource = null;
            if (app.fonts && app.fonts.allFonts && app.fonts.allFonts.length) {
                fontsSource = app.fonts.allFonts;
            } else if (app.fonts && app.fonts.length) {
                fontsSource = app.fonts;
            }

            var fontList = [];
            if (fontsSource) {
                var len = fontsSource.length;
                var maxCount = len > 3000 ? 3000 : len;
                for (var i = 0; i < maxCount; i++) {
                    try {
                        var f = fontsSource[i];
                        if (!f) continue;
                        var family = safeTrim(f.familyName || f.family || "");
                        var style = safeTrim(f.styleName || f.style || "Regular");
                        var ps = safeTrim(f.postScriptName || "");
                        if (family || ps) {
                            fontList.push({
                                family: family || ps,
                                style: style || "Regular",
                                postScriptName: ps || family
                            });
                        }
                    } catch (eF) {}
                }
            }

            return toJson({
                success: true,
                count: fontList.length,
                fonts: fontList
            });
        } catch (e) {
            return toJson({
                success: false,
                error: e.toString(),
                fonts: []
            });
        }
    };

    /**
     * Get active composition details
     */
    $.global.SE_getActiveCompInfo = function () {
        try {
            if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
                return toJson({
                    success: false,
                    error: "No active composition found. Please open or select a composition first."
                });
            }

            var comp = app.project.activeItem;
            var primaryFootagePath = "";
            var audioSources = [];
            var preferredIndex = -1;

            // Every layer with audio: file footage, precomps, muted layers (flagged)
            for (var i = 1; i <= comp.numLayers; i++) {
                var layer = comp.layer(i);
                var hasAud = false;
                try { hasAud = !!layer.hasAudio; } catch (eHa) {}
                if (!hasAud) continue;

                var src = layer.source;
                var kind = "other";
                var filePath = "";
                if (src instanceof CompItem) {
                    kind = "comp";
                } else if (src && src.file) {
                    kind = "file";
                    filePath = src.file.fsName;
                }
                var audioOn = true, remap = false, stretch = 100;
                try { audioOn = !!layer.audioEnabled; } catch (eAe) {}
                try { remap = !!layer.timeRemapEnabled; } catch (eTr) {}
                try { stretch = layer.stretch; } catch (eSt) {}

                var entry = {
                    layerIndex: i,
                    layerName: layer.name,
                    kind: kind,
                    filePath: filePath,
                    audioEnabled: audioOn,
                    selected: !!layer.selected,
                    startTime: layer.startTime,
                    inPoint: layer.inPoint,
                    outPoint: layer.outPoint,
                    stretch: stretch,
                    timeRemap: remap,
                    duration: (src && src.duration) ? src.duration : (layer.outPoint - layer.inPoint)
                };
                audioSources.push(entry);

                // Preferred source: a selected audible layer, else the first audible file layer
                if (audioOn && layer.selected && preferredIndex === -1) preferredIndex = i;
            }
            if (preferredIndex === -1) {
                for (var f = 0; f < audioSources.length; f++) {
                    if (audioSources[f].audioEnabled && audioSources[f].kind === "file") { preferredIndex = audioSources[f].layerIndex; break; }
                }
            }
            if (preferredIndex === -1) {
                for (var g = 0; g < audioSources.length; g++) {
                    if (audioSources[g].audioEnabled) { preferredIndex = audioSources[g].layerIndex; break; }
                }
            }
            for (var h = 0; h < audioSources.length; h++) {
                if (audioSources[h].layerIndex === preferredIndex && audioSources[h].kind === "file") primaryFootagePath = audioSources[h].filePath;
            }

            return toJson({
                success: true,
                id: comp.id,
                name: comp.name,
                width: comp.width,
                height: comp.height,
                frameRate: comp.frameRate,
                duration: comp.duration,
                durationFrames: Math.round(comp.duration * comp.frameRate),
                workAreaStart: comp.workAreaStart,
                workAreaDuration: comp.workAreaDuration,
                numLayers: comp.numLayers,
                primaryFootagePath: primaryFootagePath,
                preferredAudioLayer: preferredIndex,
                audioSourcesCount: audioSources.length,
                audioSources: audioSources
            });
        } catch (e) {
            return toJson({
                success: false,
                error: e.toString()
            });
        }
    };

    /**
     * Get selected footage item details from project bin
     */
    $.global.SE_getSelectedFootageInfo = function () {
        try {
            if (!app.project || !app.project.selection || app.project.selection.length === 0) {
                return toJson({
                    success: false,
                    error: "No item selected in Project panel."
                });
            }

            var item = app.project.selection[0];
            if (item instanceof FootageItem && item.file) {
                return toJson({
                    success: true,
                    name: item.name,
                    filePath: item.file.fsName,
                    width: item.width,
                    height: item.height,
                    frameRate: item.frameRate,
                    duration: item.duration,
                    hasAudio: item.hasAudio
                });
            } else if (item instanceof CompItem) {
                return toJson({
                    success: true,
                    isComp: true,
                    name: item.name,
                    width: item.width,
                    height: item.height,
                    frameRate: item.frameRate,
                    duration: item.duration
                });
            }

            return toJson({
                success: false,
                error: "Selected project item does not have a linked media file."
            });
        } catch (e) {
            return toJson({
                success: false,
                error: e.toString()
            });
        }
    };

    /**
     * Detect existing SE Caption Generator layers in active composition
     */
    $.global.SE_detectExistingCaptions = function () {
        try {
            if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
                return toJson({ count: 0, hasCaptions: false });
            }

            var comp = app.project.activeItem;
            var captionLayerCount = 0;
            var hasNullParent = false;

            for (var i = 1; i <= comp.numLayers; i++) {
                var layer = comp.layer(i);
                if (layer.name === "SE CAPTIONS") {
                    hasNullParent = true;
                }
                if (((layer.name.indexOf("SE: ") === 0) || (layer.name.indexOf("CAPTION ") === 0)) && (layer instanceof TextLayer)) {
                    captionLayerCount++;
                }
            }

            return toJson({
                count: captionLayerCount,
                hasCaptions: (captionLayerCount > 0 || hasNullParent),
                hasNullParent: hasNullParent
            });
        } catch (e) {
            return toJson({ count: 0, hasCaptions: false, error: e.toString() });
        }
    };

    /**
     * Remove existing SE Caption Generator layers
     */
    $.global.SE_removeExistingCaptions = function () {
        try {
            if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
                return toJson({ success: false, error: "No active composition." });
            }

            var comp = app.project.activeItem;
            var removedCount = 0;

            app.beginUndoGroup("Remove Existing SE Captions");
            removedCount += seRemoveEmojiLayers(comp);
            for (var i = comp.numLayers; i >= 1; i--) {
                var layer = comp.layer(i);
                if (layer.name === "SE CAPTIONS" || (((layer.name.indexOf("SE: ") === 0) || (layer.name.indexOf("CAPTION ") === 0)) && (layer instanceof TextLayer || layer.name.indexOf("[BOX]") !== -1))) {
                    layer.remove();
                    removedCount++;
                }
            }
            app.endUndoGroup();

            return toJson({ success: true, removedCount: removedCount });
        } catch (e) {
            return toJson({ success: false, error: e.toString() });
        }
    };

    // ------------------------------------------------------------------
    // Animation helpers (ExtendScript / ES3: no map/forEach/indexOf on arrays)
    // ------------------------------------------------------------------

    function setKey(prop, t, v, interp) {
        var k = prop.addKey(t);
        prop.setValueAtKey(k, v);
        try {
            prop.setInterpolationTypeAtKey(k, interp, interp);
        } catch (eI) {}
        return k;
    }

    /**
     * Move the comp time indicator (used by the caption review list)
     */
    $.global.SE_setCompTime = function (seconds) {
        try {
            var comp = app.project.activeItem;
            if (comp && comp instanceof CompItem) {
                comp.time = Math.max(0, Math.min(comp.duration, Number(seconds) || 0));
                return toJson({ success: true });
            }
            return toJson({ success: false, error: "No active composition." });
        } catch (e) {
            return toJson({ success: false, error: e.toString() });
        }
    };

    // ==================================================================
    // TEXT ANIMATION ENGINE
    // Independent of caption generation: works on any text layer, any time.
    // Everything is built from native Text Animators named "SE ...", so it
    // can be removed cleanly without touching the user's own keyframes.
    // ==================================================================

    var SE_ANIM_PREFIX = "SE ";
    var SE_LEGACY_ANIMATORS = { "Word Highlight": true, "Karaoke Fill": true, "Word Reveal": true };
    var SE_BASED_ON = { "char": 1, "word": 3, "line": 4, "all": 1 };          // Range Selector "Based On"
    var SE_ANCHOR_GROUPING = { "char": 1, "word": 2, "line": 3, "all": 4 };   // More Options > Anchor Point Grouping

    function seTextAnimators(layer) {
        return layer.property("ADBE Text Properties").property("ADBE Text Animators");
    }

    function seIsCaptionLayer(layer) {
        return (layer instanceof TextLayer) && layer.name.indexOf("SE: ") === 0;
    }

    function seCollectTextLayers(comp, target) {
        var out = [];
        if (target === "all_se") {
            for (var i = 1; i <= comp.numLayers; i++) {
                if (seIsCaptionLayer(comp.layer(i))) out.push(comp.layer(i));
            }
        } else {
            var sel = comp.selectedLayers;
            for (var s = 0; s < sel.length; s++) {
                if (sel[s] instanceof TextLayer) out.push(sel[s]);
            }
        }
        return out;
    }

    function seRemoveAnimators(layer) {
        var removed = 0;
        for (var i = seTextAnimators(layer).numProperties; i >= 1; i--) {
            var a = seTextAnimators(layer).property(i);
            if (a && (a.name.indexOf(SE_ANIM_PREFIX) === 0 || SE_LEGACY_ANIMATORS[a.name] === true)) {
                a.remove();
                removed++;
            }
        }
        return removed;
    }

    // Find a child property by any of several match names, then by English display name.
    // Protects against match names that differ between AE versions.
    function seFindProp(group, matchNames, displayNames) {
        if (!group) return null;
        var i, p;
        for (i = 0; i < matchNames.length; i++) {
            try { p = group.property(matchNames[i]); if (p) return p; } catch (e1) {}
        }
        try {
            for (i = 1; i <= group.numProperties; i++) {
                p = group.property(i);
                for (var d = 0; d < displayNames.length; d++) {
                    if (p.name === displayNames[d]) return p;
                }
                for (var m = 0; m < matchNames.length; m++) {
                    if (p.matchName && p.matchName.indexOf(matchNames[m]) === 0) return p;
                }
            }
        } catch (e2) {}
        return null;
    }

    function seSetAnchorGrouping(layer, by) {
        var textProps = layer.property("ADBE Text Properties");
        var more = seFindProp(textProps, ["ADBE Text More Options"], ["More Options"]);
        var option = seFindProp(more, ["ADBE Text Anchor Point Option"], ["Anchor Point Grouping"]) ||
                     seFindProp(textProps, ["ADBE Text Anchor Point Option"], ["Anchor Point Grouping"]);
        var align = seFindProp(more, ["ADBE Text Anchor Point Align"], ["Grouping Alignment"]) ||
                    seFindProp(textProps, ["ADBE Text Anchor Point Align"], ["Grouping Alignment"]);
        try { if (option) option.setValue(SE_ANCHOR_GROUPING[by] || 1); } catch (eO) {}
        try { if (align) align.setValue(by ? [0, -50] : [0, 0]); } catch (eA) {}
    }

    function seAddAnimator(layer, name) {
        var a = seTextAnimators(layer).addProperty("ADBE Text Animator");
        a.name = name;
        return a.propertyIndex;
    }

    function seAnimatorAt(layer, idx) {
        return seTextAnimators(layer).property(idx);
    }

    function seSetAnyValue(prop, v) {
        try { prop.setValue(v); return true; } catch (e1) {}
        if (v instanceof Array) {
            try { if (v.length === 3) { prop.setValue([v[0], v[1]]); return true; } } catch (e2) {}
            try { if (v.length === 2) { prop.setValue([v[0], v[1], 0]); return true; } } catch (e3) {}
            try { if (v.length === 3) { prop.setValue([v[0], v[1], v[2], 1]); return true; } } catch (e4) {}
        }
        return false;
    }

    // props: [[matchName, value], ...] - re-fetches the animator for every add
    function seAddAnimatorProps(layer, idx, props) {
        for (var i = 0; i < props.length; i++) {
            try {
                var group = seAnimatorAt(layer, idx).property("ADBE Text Animator Properties");
                var p = group.addProperty(props[i][0]);
                seSetAnyValue(p, props[i][1]);
            } catch (eP) {}
        }
    }

    // ------------------------------------------------------------------
    // Animation styles: the "hidden" state each style animates from (In) or to (Out)
    // ------------------------------------------------------------------
    function seStyleProps(style, distance, isOut) {
        var d = Number(distance);
        if (isNaN(d)) d = 40;
        switch (style) {
            case "fade":        return [["ADBE Text Opacity", 0]];
            case "slide_up":    return [["ADBE Text Opacity", 0], ["ADBE Text Position 3D", [0, isOut ? -d : d, 0]]];
            case "slide_down":  return [["ADBE Text Opacity", 0], ["ADBE Text Position 3D", [0, isOut ? d : -d, 0]]];
            case "slide_left":  return [["ADBE Text Opacity", 0], ["ADBE Text Position 3D", [isOut ? -d : d, 0, 0]]];
            case "slide_right": return [["ADBE Text Opacity", 0], ["ADBE Text Position 3D", [isOut ? d : -d, 0, 0]]];
            case "drop":        return [["ADBE Text Opacity", 0], ["ADBE Text Position 3D", [0, isOut ? d * 1.5 : -d * 1.5, 0]]];
            case "rise_blur":   return [["ADBE Text Opacity", 0], ["ADBE Text Position 3D", [0, isOut ? -d : d, 0]], ["ADBE Text Blur", [30, 30]]];
            case "pop":         return [["ADBE Text Opacity", 0], ["ADBE Text Scale 3D", [0, 0, 100]]];
            case "zoom":        return [["ADBE Text Opacity", 0], ["ADBE Text Scale 3D", [250, 250, 100]]];
            case "stretch":     return [["ADBE Text Opacity", 0], ["ADBE Text Scale 3D", [100, 0, 100]]];
            case "flip":        return [["ADBE Text Opacity", 0], ["ADBE Text Scale 3D", [0, 100, 100]]];
            case "blur":        return [["ADBE Text Opacity", 0], ["ADBE Text Blur", [40, 40]]];
            case "rotate":      return [["ADBE Text Opacity", 0], ["ADBE Text Rotation", isOut ? 45 : -45], ["ADBE Text Position 3D", [0, d * 0.5, 0]]];
            case "skew":        return [["ADBE Text Opacity", 0], ["ADBE Text Skew", isOut ? -40 : 40], ["ADBE Text Position 3D", [isOut ? -d * 0.5 : d * 0.5, 0, 0]]];
            case "spread":      return [["ADBE Text Opacity", 0], ["ADBE Text Tracking Amount", 60]];
            case "typewriter":  return [["ADBE Text Opacity", 0]];
            case "scramble":    return [["ADBE Text Opacity", 0], ["ADBE Text Character Offset", 30]];
        }
        return null;
    }

    function seStyleUsesScaleOrRotate(style) {
        return style === "pop" || style === "zoom" || style === "rotate" || style === "stretch" || style === "flip" || style === "skew" || style === "pulse";
    }

    // Easing functions as expression source (ES3: works in Legacy and JavaScript engines)
    var SE_EASE_SRC =
        'function E(x){' +
        'if(EZ=="linear")return x;' +
        'if(EZ=="step")return x>0?1:0;' +
        'if(EZ=="inout")return x<0.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;' +
        'if(EZ=="overshoot"){var c1=1.9,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2);}' +
        'if(EZ=="elastic"){if(x<=0)return 0;if(x>=1)return 1;return Math.pow(2,-10*x)*Math.sin((x*10-0.75)*(2*Math.PI/3))+1;}' +
        'if(EZ=="bounce"){var n1=7.5625,d1=2.75;if(x<1/d1)return n1*x*x;if(x<2/d1){x-=1.5/d1;return n1*x*x+0.75;}if(x<2.5/d1){x-=2.25/d1;return n1*x*x+0.9375;}x-=2.625/d1;return n1*x*x+0.984375;}' +
        'return 1-Math.pow(1-x,3);}';

    // Unit position in the reveal order (0 = first)
    var SE_ORDER_SRC =
        'var n=textTotal,i=textIndex-1,k=i;' +
        'if(ORD=="reverse")k=n-1-i;' +
        'else if(ORD=="center")k=Math.abs(i-(n-1)/2)*2;' +
        'else if(ORD=="edges")k=(n-1)-Math.abs(i-(n-1)/2)*2;' +
        'else if(ORD=="random"){seedRandom(SEED*1000+textIndex,true);k=Math.floor(random(0,n));}';

    function seNum(v, def) { var n = Number(v); return isNaN(n) ? def : n; }

    function seQuote(s) { return '"' + String(s).replace(/[^a-z_]/gi, '') + '"'; }

    /**
     * Expression for In / Out by unit. Reads thisLayer.inPoint / outPoint live,
     * so trimming or moving the layer keeps the animation in place.
     */
    function seUnitExpression(phase, style, dur, overlap, order, easing, seed) {
        var ez = (style === "typewriter") ? "step" : easing;
        var head = 'var D=' + dur.toFixed(4) + ',OV=' + overlap.toFixed(3) + ',ORD=' + seQuote(order) + ',EZ=' + seQuote(ez) + ',SEED=' + seed + ';';
        var timing = 'var u=n>1?D/(1+(n-1)*(1-OV)):D,s=n>1?(D-u)/(n-1):0;' +
            (phase === "in"
                ? 'var p=(time-thisLayer.inPoint-k*s)/u;'
                : 'var p=(time-(thisLayer.outPoint-D)-k*s)/u;') +
            'p=Math.max(0,Math.min(1,p));';
        var amount;
        if (style === "scramble") {
            amount = (phase === "in")
                ? 'var a;if(p>=1)a=0;else if(p<=0)a=100;else{seedRandom(textIndex*31+Math.floor(timeToFrames(time)/2),true);a=random(15,100);}'
                : 'var a;if(p<=0)a=0;else if(p>=1)a=100;else{seedRandom(textIndex*31+Math.floor(timeToFrames(time)/2),true);a=random(15,100);}';
        } else {
            if (ez === "step") {
                amount = (phase === "in") ? 'var a=p>0?0:100;' : 'var a=p>0?100:0;';
            } else {
                amount = (phase === "in") ? 'var a=100*(1-E(p));' : 'var a=100*(1-E(1-p));';
            }
        }
        return head + SE_ORDER_SRC + SE_EASE_SRC + timing + amount + '[a,a,a]';
    }

    // Looping animations while the layer is visible
    function seLoopSetup(style, intensity, distanceDefault) {
        var I = seNum(intensity, 0);
        switch (style) {
            case "wave":    return { props: [["ADBE Text Position 3D", [0, -(I || 8), 0]]] };
            case "float":   return { props: [["ADBE Text Position 3D", [0, -(I || 6), 0]]] };
            case "pulse":   return { props: [["ADBE Text Scale 3D", [100 + (I || 8), 100 + (I || 8), 100]]] };
            case "shake":   return { props: [["ADBE Text Position 3D", [I || 3, I || 3, 0]]] };
            case "flicker": return { props: [["ADBE Text Opacity", Math.max(0, 100 - (I || 70))]] };
            case "swing":   return { props: [["ADBE Text Rotation", I || 6]] };
        }
        return null;
    }

    function seLoopExpression(style, speed) {
        var head = 'var SPD=' + Math.max(0.05, seNum(speed, 1)).toFixed(3) + ',PHS=0.55,i=textIndex-1,t=time-thisLayer.inPoint;';
        switch (style) {
            case "wave":    return head + 'var a=100*Math.sin(2*Math.PI*SPD*t-i*PHS);[a,a,a]';
            case "float":   return head + 'var a=100*Math.sin(Math.PI*SPD*t);[a,a,a]';
            case "pulse":   return head + 'var a=50+50*Math.sin(2*Math.PI*SPD*t-i*PHS);[a,a,a]';
            case "swing":   return head + 'var a=100*Math.sin(2*Math.PI*SPD*t*0.7-i*PHS);[a,a,a]';
            case "shake":   return head + 'seedRandom(textIndex*17+Math.floor(timeToFrames(time)/Math.max(1,Math.round(2/SPD))),true);[random(-100,100),random(-100,100),0]';
            case "flicker": return head + 'seedRandom(textIndex*23+Math.floor(timeToFrames(time)/2),true);var a=random()>0.82?100:0;[a,a,a]';
        }
        return '[0,0,0]';
    }

    // Create an animator with one Expression Selector (no Range Selector)
    function seAddExpressionAnimator(layer, name, props, basedOn, expression) {
        var idx = seAddAnimator(layer, name);
        seAddAnimatorProps(layer, idx, props);
        var sels = seAnimatorAt(layer, idx).property("ADBE Text Selectors");
        // Remove any default Range Selector so only our expression decides the amount
        for (var r = sels.numProperties; r >= 1; r--) {
            try {
                if (sels.property(r).matchName === "ADBE Text Selector") sels.property(r).remove();
            } catch (eR) {}
            sels = seAnimatorAt(layer, idx).property("ADBE Text Selectors");
        }
        seAnimatorAt(layer, idx).property("ADBE Text Selectors").addProperty("ADBE Text Expressible Selector");
        var sel = seAnimatorAt(layer, idx).property("ADBE Text Selectors").property(1);
        var basedOnProp = seFindProp(sel, ["ADBE Text Range Type2", "ADBE Text Expressible Type"], ["Based On"]);
        try { if (basedOnProp) basedOnProp.setValue(basedOn); } catch (eB) {}
        var amt = seFindProp(sel, ["ADBE Text Expressible Amount"], ["Amount"]);
        if (!amt) {
            // Last resort: the selector's only expression-capable property is Amount
            for (var q = 1; q <= sel.numProperties; q++) {
                try { if (sel.property(q).canSetExpression) { amt = sel.property(q); break; } } catch (eQ) {}
            }
        }
        if (!amt) throw new Error("Could not find the Expression Selector Amount property.");
        amt.expression = expression;
        return idx;
    }

    function seLayerWords(layer) {
        try {
            var txt = String(layer.property("ADBE Text Properties").property("ADBE Text Document").value.text);
            var toks = txt.split(/\s+/);
            var out = [];
            for (var i = 0; i < toks.length; i++) if (toks[i].length) out.push(toks[i]);
            return out;
        } catch (e) { return []; }
    }

    function seLayerWordCount(layer) {
        return seLayerWords(layer).length;
    }

    // Word times saved by the caption generator in the layer comment: SE_WORDS:[[start,end],...]
    function seReadWordTimes(layer) {
        try {
            var c = String(layer.comment || "");
            var i = c.indexOf("SE_WORDS:");
            if (i === -1) return null;
            var json = c.substring(i + 9).split("\n")[0];
            var arr = eval("(" + json + ")");
            return (arr instanceof Array) ? arr : null;
        } catch (e) { return null; }
    }

    // Word times relative to layer.startTime; real speech timing when saved, else even spacing
    function seWordTimesRelative(layer, n) {
        var saved = seReadWordTimes(layer);
        var out = [], i;
        if (saved && saved.length === n) {
            for (i = 0; i < n; i++) out.push([Number(saved[i][0]), Number(saved[i][1])]);
            return { times: out, synced: true };
        }
        var a = layer.inPoint - layer.startTime, b = layer.outPoint - layer.startTime;
        var slot = (b - a) / n;
        for (i = 0; i < n; i++) out.push([a + i * slot, a + (i + 1) * slot]);
        return { times: out, synced: false };
    }

    function seTimesLiteral(times) {
        var parts = [];
        for (var i = 0; i < times.length; i++) parts.push("[" + times[i][0].toFixed(3) + "," + times[i][1].toFixed(3) + "]");
        return "[" + parts.join(",") + "]";
    }

    /**
     * Spoken word sync, baked as expressions using the saved speech timing.
     */
    function seAddSyncAnimation(layer, data) {
        var sync = data.sync || {};
        var mode = sync.mode;
        if (!mode || mode === "none") return null;
        var n = seLayerWordCount(layer);
        if (n < 1) return null;
        var wt = seWordTimesRelative(layer, n);
        var T = seTimesLiteral(wt.times);
        var color = hexToRgb(sync.color || "#5B8CFF");
        var pop = seNum(sync.popScale, 115);
        var head = 'var T=' + T + ',t=time-thisLayer.startTime,i=textIndex-1,a=0;';

        if (mode === "reveal") {
            var rs = sync.revealStyle || "fade";
            var props = seStyleProps(rs, seNum(data.distance, 40) * 0.6, false) || [["ADBE Text Opacity", 0]];
            var ez = (sync.revealEasing || (rs === "pop" ? "overshoot" : "smooth"));
            var expr = head + 'var EZ=' + seQuote(ez) + ',R=0.18;' + SE_EASE_SRC +
                'if(i<T.length){var p=Math.max(0,Math.min(1,(t-T[i][0])/R));a=100*(1-E(p));}[a,a,a]';
            seAddExpressionAnimator(layer, SE_ANIM_PREFIX + "Sync: reveal " + rs, props, 3, expr);
            return wt.synced;
        }

        if (mode === "karaoke") {
            var kexpr = head + 'if(i<T.length){var d=Math.max(0.04,Math.min(0.15,T[i][1]-T[i][0]));a=100*Math.max(0,Math.min(1,(t-T[i][0])/d));}[a,a,a]';
            seAddExpressionAnimator(layer, SE_ANIM_PREFIX + "Sync: karaoke", [["ADBE Text Fill Color", color]], 3, kexpr);
            return wt.synced;
        }

        // highlight / highlight_pop / pop: active word only, with a short smooth ramp
        var hp = [];
        if (mode === "highlight" || mode === "highlight_pop") hp.push(["ADBE Text Fill Color", color]);
        if (mode === "pop" || mode === "highlight_pop") hp.push(["ADBE Text Scale 3D", [pop, pop, 100]]);
        var hexpr = head + 'var R=0.05;' +
            'if(i<T.length){var s=T[i][0],e=T[i][1];' +
            'if(i+1<T.length){var nx=T[i+1][0];e=(nx-e<0.12)?nx:Math.min(e,nx);}' +
            'if(t>=s&&t<e){a=100*Math.min(1,(t-s)/R,(e-t)/R);}}[a,a,a]';
        seAddExpressionAnimator(layer, SE_ANIM_PREFIX + "Sync: " + mode, hp, 3, hexpr);
        return wt.synced;
    }

    /**
     * Keyword emphasis: colour (and optional scale) on matching words. Static, no timing.
     */
    function seAddEmphasis(layer, emph) {
        if (!emph || !emph.enabled) return 0;
        var words = seLayerWords(layer);
        var list = String(emph.words || "").toLowerCase().split(/[,\n;]+/);
        var items = [];
        for (var l = 0; l < list.length; l++) {
            var it = list[l].replace(/^\s+|\s+$/g, "");
            if (it) items.push(it);
        }
        var hits = [];
        for (var w = 0; w < words.length; w++) {
            var core = words[w].toLowerCase().replace(/^[^\wঀ-৿ऀ-ॿ]+|[^\wঀ-৿ऀ-ॿ]+$/g, "");
            var match = false;
            if (emph.numbers && /\d/.test(core)) match = true;
            for (var k = 0; k < items.length && !match; k++) {
                var item = items[k];
                if (item.charAt(item.length - 1) === "*") match = core.indexOf(item.slice(0, -1)) === 0 && core.length > 0;
                else match = (core === item);
            }
            if (match) hits.push(w);
        }
        if (!hits.length) return 0;
        var props = [["ADBE Text Fill Color", hexToRgb(emph.color || "#FFD400")]];
        var sc = seNum(emph.scale, 100);
        if (sc !== 100) props.push(["ADBE Text Scale 3D", [sc, sc, 100]]);
        var expr = 'var K=[' + hits.join(",") + '],j=textIndex-1,a=0;for(var q=0;q<K.length;q++){if(K[q]==j){a=100;break;}}[a,a,a]';
        seAddExpressionAnimator(layer, SE_ANIM_PREFIX + "Emphasis", props, 3, expr);
        return hits.length;
    }

    function seAddUnitAnimation(layer, phase, cfg, durSec, data, seed) {
        var props = seStyleProps(cfg.style, data.distance, phase === "out");
        if (!props) return false;
        var by = SE_BASED_ON[cfg.by] ? cfg.by : "all";
        var overlap = (by === "all") ? 1 : Math.max(0, Math.min(0.95, seNum(cfg.overlap, 0.6)));
        if (cfg.style === "typewriter") overlap = 0;
        var order = (by === "all") ? "forward" : (cfg.order || "forward");
        var easing = cfg.easing || "smooth";
        var expr = seUnitExpression(phase, cfg.style, durSec, overlap, order, easing, seed);
        seAddExpressionAnimator(layer, SE_ANIM_PREFIX + (phase === "out" ? "Out" : "In") + ": " + cfg.style + " / " + by, props, SE_BASED_ON[by], expr);
        return true;
    }

    function seAddLoopAnimation(layer, loop) {
        if (!loop || !loop.style || loop.style === "none") return false;
        var setup = seLoopSetup(loop.style, loop.intensity);
        if (!setup) return false;
        var by = SE_BASED_ON[loop.by] ? loop.by : "char";
        if (loop.style === "float") by = "all";
        seAddExpressionAnimator(layer, SE_ANIM_PREFIX + "Loop: " + loop.style, setup.props, SE_BASED_ON[by], seLoopExpression(loop.style, loop.speed));
        return true;
    }

    /**
     * AE twirls open every layer a script adds properties to. With only these
     * layers selected, "Reveal Properties with Keyframes" shows just keyframed
     * properties - SE animators are expression based, so the layers fold shut.
     * Selection uses Select All / Deselect All (one step each): toggling layers one
     * by one makes AE redraw the Properties panel every time and takes seconds.
     * The user's layer selection is restored afterwards.
     */
    function seTidyTimeline(comp, layers) {
        try {
            if (!layers || !layers.length) return;
            var revealId = app.findMenuCommandId("Reveal Properties with Keyframes");
            var selAllId = app.findMenuCommandId("Select All");
            var deselId = app.findMenuCommandId("Deselect All");
            if (!revealId || !selAllId || !deselId) return;      // localized AE: skip quietly

            var isTarget = {};
            for (var t = 0; t < layers.length; t++) isTarget[layers[t].index] = true;
            var unlocked = 0, others = 0;
            for (var u = 1; u <= comp.numLayers; u++) {
                var lu = comp.layer(u);
                if (!lu.locked) unlocked++;
                if (!isTarget[u] && !lu.locked) others++;
            }
            if (others > 25) return;                              // would need many single toggles

            var prevSel = [];
            for (var s = 0; s < comp.selectedLayers.length; s++) prevSel.push(comp.selectedLayers[s]);
            try { var v = comp.openInViewer(); if (v) v.setActive(); } catch (eV) {}

            app.executeCommand(selAllId);
            if (comp.selectedLayers.length < unlocked) {
                // Select All went to another panel - put things back and leave the timeline as is
                try { app.executeCommand(deselId); } catch (eD0) {}
                for (var r0 = 0; r0 < prevSel.length; r0++) { try { prevSel[r0].selected = true; } catch (eR0) {} }
                return;
            }
            for (var o = 1; o <= comp.numLayers; o++) {
                if (!isTarget[o]) { try { comp.layer(o).selected = false; } catch (eO) {} }
            }
            app.executeCommand(revealId);
            if (prevSel.length >= unlocked) {
                app.executeCommand(selAllId);                     // everything was selected before
                return;
            }
            app.executeCommand(deselId);
            for (var x = comp.selectedLayers.length - 1; x >= 0; x--) { try { comp.selectedLayers[x].selected = false; } catch (eX) {} }
            if (prevSel.length <= 40) {
                for (var b = 0; b < prevSel.length; b++) { try { prevSel[b].selected = true; } catch (e3) {} }
            }
        } catch (e) {}
    }

    /**
     * Fold the animated layers shut again. Called by the panel in a SEPARATE call a
     * moment after Apply/Remove: AE reveals newly added properties only when it next
     * redraws the timeline, so collapsing inside the same script would be undone.
     * payload: { target: "selected" | "all_se", min }
     */
    $.global.SE_tidyAnimTargets = function (payloadJson) {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false });
            var data = eval("(" + payloadJson + ")");
            var layers = seCollectTextLayers(comp, data.target);
            if (layers.length < (data.min || 1)) return toJson({ success: true, skipped: true });
            seTidyTimeline(comp, layers);
            return toJson({ success: true });
        } catch (e) {
            return toJson({ success: false, error: e.toString() });
        }
    };

    // ------------------------------------------------------------------
    // Auto emoji: image layers parented to the caption they belong to
    // ------------------------------------------------------------------
    var SE_EMOJI_TAG = "SE_EMOJI";

    function seIsEmojiLayer(layer) {
        try {
            return String(layer.comment || "").indexOf(SE_EMOJI_TAG) === 0 || layer.name.indexOf("SE Emoji") === 0;
        } catch (e) { return false; }
    }

    function seRemoveEmojiLayers(comp) {
        var n = 0;
        for (var i = comp.numLayers; i >= 1; i--) {
            var l = comp.layer(i);
            if (!seIsEmojiLayer(l)) continue;
            try {
                if (l.locked) l.locked = false;
                l.remove();
                n++;
            } catch (e) {}
        }
        return n;
    }

    function seCaptionFontSize(layer) {
        try {
            var fsz = layer.property("ADBE Text Properties").property("ADBE Text Document").value.fontSize;
            if (fsz > 0) return fsz;
        } catch (e) {}
        return 0;
    }

    /** Widest text box of a caption while it is fully on screen */
    function seCaptionRect(layer, fps) {
        var fd = 1 / (fps || 30);
        var times = [(layer.inPoint + layer.outPoint) / 2, layer.outPoint - fd * 2, layer.outPoint - fd];
        var best = null;
        for (var i = 0; i < times.length; i++) {
            try {
                var t = Math.max(layer.inPoint, Math.min(times[i], layer.outPoint - fd));
                var r = layer.sourceRectAtTime(t, false);
                if (r && r.width > 0 && (!best || r.width * r.height > best.width * best.height)) best = r;
            } catch (e) {}
        }
        return best;
    }

    /** Caption layers with their words and word timing (comp time), for the emoji picker */
    $.global.SE_getCaptionsForEmoji = function () {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false, error: "Open a composition first." });
            var caps = [], emojiCount = 0;
            for (var i = 1; i <= comp.numLayers; i++) {
                var layer = comp.layer(i);
                if (seIsEmojiLayer(layer)) { emojiCount++; continue; }
                if (!seIsCaptionLayer(layer)) continue;
                var words = seLayerWords(layer);
                if (!words.length) continue;
                var wt = seWordTimesRelative(layer, words.length);
                var list = [];
                for (var w = 0; w < words.length; w++) {
                    list.push({ word: words[w], start: layer.startTime + wt.times[w][0], end: layer.startTime + wt.times[w][1] });
                }
                caps.push({ index: i, name: layer.name, start: layer.inPoint, end: layer.outPoint, words: list, synced: wt.synced });
            }
            caps.sort(function (a, b) { return a.start - b.start; });
            return toJson({ success: true, captions: caps, emojiCount: emojiCount, fps: comp.frameRate, compName: comp.name });
        } catch (e) {
            return toJson({ success: false, error: e.toString() });
        }
    };

    function seEmojiFolder() {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof FolderItem && it.name === "SE Emoji") return it;
        }
        return app.project.items.addFolder("SE Emoji");
    }

    function seFootageByPath() {
        var map = {};
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            try {
                if (it instanceof FootageItem && it.mainSource && it.mainSource.file) map[it.mainSource.file.fsName] = it;
            } catch (e) {}
        }
        return map;
    }

    function seEmojiAnimExpressions(anim, H, floatOn) {
        var ex = { scale: "", rotation: "", position: "", opacity: "" };
        var out = "var o = outPoint - time;";
        var yLines = "";
        if (anim === "pop") {
            ex.scale = "var t = time - inPoint; " + out + " var k = 1;\n" +
                "if (t < 0.8) k = 1 - Math.exp(-8 * t) * Math.cos(15 * t);\n" +
                "if (o < 0.15) k *= Math.max(0, o / 0.15);\nvalue * k;";
            ex.rotation = "var t = time - inPoint;\nvalue + (t < 0.9 ? -16 * Math.exp(-6 * t) * Math.cos(13 * t) : 0);";
        } else if (anim === "bounce") {
            yLines += "if (t < 1.2) y -= " + Math.round(H * 1.1) + " * Math.exp(-5 * t) * Math.abs(Math.cos(9 * t));\n";
            ex.opacity = "var t = time - inPoint; " + out + "\nvalue * Math.max(0, Math.min(1, t / 0.08, o / 0.12));";
            ex.scale = "var t = time - inPoint; var sq = t < 1.2 ? 0.12 * Math.exp(-5 * t) * Math.cos(18 * t) : 0;\nvalue + [value[0] * sq, -value[1] * sq];";
        } else if (anim === "slide") {
            yLines += "var x = Math.min(1, t / 0.35); y += Math.pow(1 - x, 3) * " + Math.round(H * 0.6) + ";\n";
            ex.opacity = "var t = time - inPoint; " + out + "\nvalue * Math.max(0, Math.min(1, t / 0.2, o / 0.15));";
        } else if (anim === "fade") {
            ex.opacity = "var t = time - inPoint; " + out + "\nvalue * Math.max(0, Math.min(1, t / 0.25, o / 0.2));";
        }
        if (floatOn) yLines += "y += Math.sin(t * 2.4) * " + (H * 0.05).toFixed(1) + ";\n";
        ex.yLines = yLines;
        return ex;
    }

    /**
     * Position expression: preferred spot next to the text, a fallback spot when the
     * preferred one would leave the frame (e.g. BESIDE a very wide caption), and a final
     * clamp so the emoji is always fully on screen. Spots are in the caption's layer space.
     */
    function seEmojiPositionExpression(pref, alt, H, yLines) {
        var f = function (n) { return Number(n).toFixed(2); };
        return "var P = thisLayer.parent;\n" +
            "var A = [" + f(pref[0]) + ", " + f(pref[1]) + "], B = [" + f(alt[0]) + ", " + f(alt[1]) + "];\n" +
            "var m = " + f(H * 0.55 + 8) + ";\n" +
            "function inside(p) { var c = P.toComp(p); return c[0] >= m && c[0] <= thisComp.width - m && c[1] >= m && c[1] <= thisComp.height - m; }\n" +
            "var c = P.toComp(inside(A) ? A : B);\n" +
            "c = [Math.min(Math.max(c[0], m), thisComp.width - m), Math.min(Math.max(c[1], m), thisComp.height - m)];\n" +
            "var t = time - inPoint; var y = 0;\n" + (yLines || "") +
            "P.fromComp(c) + [0, y];";
    }

    /**
     * Add emoji layers.
     * payload: { items: [{ index, name, file, time, label }],
     *            size (x caption font size), position: above|below|right,
     *            anim: pop|bounce|slide|fade|none, float, replace }
     */
    $.global.SE_addEmojiLayers = function (payloadJson) {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false, error: "Open a composition first." });
            var data = eval("(" + payloadJson + ")");
            var items = data.items || [];
            var fd = comp.frameDuration;

            // Resolve the caption layers before anything is added (indices shift afterwards)
            var targets = [];
            for (var t = 0; t < items.length; t++) {
                var L = null;
                try { L = comp.layer(items[t].index); } catch (eL) {}
                if (!L || L.name !== items[t].name) {
                    L = null;
                    for (var s = 1; s <= comp.numLayers; s++) {
                        if (comp.layer(s).name === items[t].name && seIsCaptionLayer(comp.layer(s))) { L = comp.layer(s); break; }
                    }
                }
                targets.push(L);
            }

            app.beginUndoGroup("SE Add Emojis");
            var removed = (data.replace !== false) ? seRemoveEmojiLayers(comp) : 0;
            var folder = null, byPath = seFootageByPath();
            var sizeMul = Number(data.size) || 1.6;
            var where = data.position || "above";
            var anim = data.anim || "pop";
            var added = 0, failed = 0, lastErr = "";

            for (var k = 0; k < items.length; k++) {
                var cap = targets[k];
                if (!cap) { failed++; continue; }
                try {
                    var f = new File(items[k].file);
                    if (!f.exists) throw new Error("Image missing: " + items[k].file);
                    var item = byPath[f.fsName];
                    if (!item) {
                        if (!folder) folder = seEmojiFolder();
                        item = app.project.importFile(new ImportOptions(f));
                        item.parentFolder = folder;
                        byPath[f.fsName] = item;
                    }
                    if (item.name.indexOf("SE Emoji") !== 0) {
                        try { item.name = "SE Emoji: " + String(items[k].label || "emoji").substr(0, 40); } catch (eN) {}
                    }

                    var lay = comp.layers.add(item, Math.max(fd, comp.duration));
                    lay.moveBefore(cap);
                    lay.name = "SE Emoji: " + String(items[k].label || "emoji").substr(0, 40);
                    lay.comment = SE_EMOJI_TAG;
                    lay.label = 2;

                    // Timing: pops on the spoken word and leaves with its caption, but always stays
                    // on screen long enough to be seen (a late word pops a little earlier)
                    var MIN_VIS = 0.7;
                    lay.startTime = 0;
                    var want = Number(items[k].time);
                    if (!isFinite(want)) want = cap.inPoint;
                    var tIn = Math.max(cap.inPoint, Math.min(want, cap.outPoint - MIN_VIS));
                    var tOut = Math.min(comp.duration, Math.max(cap.outPoint, tIn + MIN_VIS));
                    lay.inPoint = tIn;
                    lay.outPoint = tOut;

                    // Size relative to the caption's font size
                    var fontPx = seCaptionFontSize(cap) || Math.round(comp.height / 22);
                    var H = fontPx * sizeMul;
                    var sc = H / Math.max(item.width, item.height) * 100;
                    lay.transform.scale.setValue([sc, sc]);

                    // Place next to the text, in the caption's own space so it follows the caption
                    var r = seCaptionRect(cap, comp.frameRate) || { left: -fontPx * 2, top: -fontPx, width: fontPx * 4, height: fontPx };
                    var gap = Math.round(fontPx * 0.22);
                    var cx = r.left + r.width / 2;
                    var spotAbove = [cx, r.top - gap - H / 2];
                    var spotBelow = [cx, r.top + r.height + gap + H / 2];
                    var spotRight = [r.left + r.width + gap + H / 2, r.top + r.height / 2];
                    var pref = spotAbove, alt = spotBelow;
                    if (where === "below") { pref = spotBelow; alt = spotAbove; }
                    else if (where === "right") { pref = spotRight; alt = spotAbove; }
                    lay.parent = cap;
                    lay.transform.anchorPoint.setValue([item.width / 2, item.height / 2]);
                    lay.transform.position.setValue(pref);
                    lay.transform.rotation.setValue(0);

                    var ex = seEmojiAnimExpressions(anim, H, !!data["float"]);
                    if (ex.scale) lay.transform.scale.expression = ex.scale;
                    if (ex.rotation) lay.transform.rotation.expression = ex.rotation;
                    if (ex.opacity) lay.transform.opacity.expression = ex.opacity;
                    lay.transform.position.expression = seEmojiPositionExpression(pref, alt, H, ex.yLines);
                    added++;
                } catch (eI) {
                    failed++;
                    lastErr = eI.toString();
                }
            }
            // AE selects every layer it adds; leave the user's selection alone
            for (var z = comp.selectedLayers.length - 1; z >= 0; z--) {
                try { if (seIsEmojiLayer(comp.selectedLayers[z])) comp.selectedLayers[z].selected = false; } catch (eZ) {}
            }
            app.endUndoGroup();
            return toJson({ success: added > 0 || items.length === 0, count: added, removed: removed, failed: failed, error: added > 0 ? "" : (lastErr || "No emoji layers were added.") });
        } catch (e) {
            try { app.endUndoGroup(); } catch (ignore) {}
            return toJson({ success: false, error: "ExtendScript Error: " + e.toString() });
        }
    };

    /** Fold emoji layers shut after adding (AE opens layers that get expressions) */
    $.global.SE_tidyEmojiLayers = function () {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false });
            var layers = [];
            for (var i = 1; i <= comp.numLayers; i++) if (seIsEmojiLayer(comp.layer(i))) layers.push(comp.layer(i));
            if (layers.length) seTidyTimeline(comp, layers);
            return toJson({ success: true });
        } catch (e) {
            return toJson({ success: false, error: e.toString() });
        }
    };

    $.global.SE_removeEmojiLayers = function () {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false, error: "Open a composition first." });
            app.beginUndoGroup("SE Remove Emojis");
            var n = seRemoveEmojiLayers(comp);
            app.endUndoGroup();
            return toJson({ success: true, count: n });
        } catch (e) {
            try { app.endUndoGroup(); } catch (ignore) {}
            return toJson({ success: false, error: e.toString() });
        }
    };

    /**
     * Caption layers of the active comp as subtitle cues, so exports include any
     * text or timing edits made in After Effects after generation.
     * Times are comp times in seconds (layer in/out points).
     */
    $.global.SE_getCaptionLayersForExport = function () {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false, error: "No active composition." });
            var cues = [];
            for (var i = 1; i <= comp.numLayers; i++) {
                var layer = comp.layer(i);
                if (!seIsCaptionLayer(layer)) continue;
                var txt = "";
                try { txt = String(layer.property("ADBE Text Properties").property("ADBE Text Document").value.text); } catch (eT) {}
                txt = txt.replace(/\r\n|\r|\u0003/g, "\n").replace(/^\s+|\s+$/g, "");
                if (!txt) continue;
                var start = Math.max(0, layer.inPoint), end = Math.min(comp.duration, layer.outPoint);
                if (end <= start) continue;
                cues.push({ text: txt, start: start, end: end, enabled: layer.enabled });
            }
            cues.sort(function (a, b) { return a.start - b.start; });
            return toJson({ success: true, captions: cues, compName: comp.name });
        } catch (e) {
            return toJson({ success: false, error: e.toString() });
        }
    };

    /**
     * Counts for the Animate tab ("3 text layers selected · 24 SE captions")
     */
    $.global.SE_getAnimTargetInfo = function () {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false, error: "No active composition." });
            var selText = 0, selOther = 0, seCount = 0;
            for (var s = 0; s < comp.selectedLayers.length; s++) {
                if (comp.selectedLayers[s] instanceof TextLayer) selText++; else selOther++;
            }
            for (var i = 1; i <= comp.numLayers; i++) if (seIsCaptionLayer(comp.layer(i))) seCount++;
            return toJson({ success: true, selectedText: selText, selectedOther: selOther, seCaptions: seCount, compName: comp.name });
        } catch (e) {
            return toJson({ success: false, error: e.toString() });
        }
    };

    /**
     * Apply text animation (v2, expression based).
     * payload: { target: "selected" | "all_se", replace,
     *            in:  { style, by, frames, easing, order, overlap },
     *            out: { style, by, frames, easing, order, overlap },
     *            loop: { style, by, intensity, speed },
     *            sync: { mode, color, popScale, revealStyle },
     *            emphasis: { enabled, words, numbers, color, scale },
     *            distance }
     */
    $.global.SE_applyTextAnimation = function (payloadJson) {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false, error: "Open a composition first." });
            var data = eval("(" + payloadJson + ")");
            var layers = seCollectTextLayers(comp, data.target);
            if (!layers.length) {
                return toJson({ success: false, error: (data.target === "all_se") ? "No SE caption layers in this composition." : "Select one or more text layers first." });
            }

            var fps = comp.frameRate;
            var inCfg = data["in"] || {};
            var outCfg = data.out || {};
            var loopCfg = data.loop || {};
            var hasIn = !!(inCfg.style && inCfg.style !== "none");
            var hasOut = !!(outCfg.style && outCfg.style !== "none");
            var hasLoop = !!(loopCfg.style && loopCfg.style !== "none");
            var syncMode = (data.sync && data.sync.mode) || "none";
            var done = 0, skipped = 0, evenTimed = 0, emphasized = 0, lastErr = "";

            app.beginUndoGroup("SE Animate Text");
            for (var L = 0; L < layers.length; L++) {
                var layer = layers[L];
                try {
                    if (layer.locked) { skipped++; continue; }
                    if (data.replace !== false) seRemoveAnimators(layer);

                    var layerDur = layer.outPoint - layer.inPoint;
                    var inD = hasIn ? Math.max(1, seNum(inCfg.frames, 10)) / fps : 0;
                    var outD = hasOut ? Math.max(1, seNum(outCfg.frames, 6)) / fps : 0;
                    var avail = layerDur * 0.95;
                    if (inD + outD > avail && inD + outD > 0) {
                        var k = avail / (inD + outD);
                        inD *= k;
                        outD *= k;
                    }

                    // Scale/rotate pivot: the unit being animated
                    var grouping = null;
                    if (hasIn && seStyleUsesScaleOrRotate(inCfg.style)) grouping = inCfg.by;
                    else if (syncMode === "pop" || syncMode === "highlight_pop" || (syncMode === "reveal" && data.sync.revealStyle === "pop")) grouping = "word";
                    else if (hasOut && seStyleUsesScaleOrRotate(outCfg.style)) grouping = outCfg.by;
                    else if (hasLoop && (loopCfg.style === "pulse" || loopCfg.style === "swing")) grouping = loopCfg.by || "char";
                    if (data.emphasis && data.emphasis.enabled && seNum(data.emphasis.scale, 100) !== 100 && !grouping) grouping = "word";
                    if (grouping) seSetAnchorGrouping(layer, grouping);

                    // Stack order matters: emphasis < in/out < loop < sync (sync highlight wins)
                    emphasized += seAddEmphasis(layer, data.emphasis);
                    if (hasIn) seAddUnitAnimation(layer, "in", inCfg, inD, data, 11 + L);
                    if (hasOut) seAddUnitAnimation(layer, "out", outCfg, outD, data, 97 + L);
                    if (hasLoop) seAddLoopAnimation(layer, loopCfg);
                    var synced = seAddSyncAnimation(layer, data);
                    if (synced === false) evenTimed++;
                    done++;
                } catch (eL) {
                    lastErr = eL.toString();
                    skipped++;
                }
            }
            app.endUndoGroup();

            return toJson({
                success: done > 0,
                count: done,
                skipped: skipped,
                evenTimed: evenTimed,
                emphasized: emphasized,
                error: done > 0 ? "" : (lastErr || "Nothing was animated.")
            });
        } catch (e) {
            try { app.endUndoGroup(); } catch (ignore) {}
            return toJson({ success: false, error: "ExtendScript Error: " + e.toString() });
        }
    };

    /**
     * Text, duration and saved word timing of the first selected text layer
     * (used for the live preview in the panel).
     */
    $.global.SE_getPreviewSource = function () {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false });
            var layer = null;
            for (var s = 0; s < comp.selectedLayers.length; s++) {
                if (comp.selectedLayers[s] instanceof TextLayer) { layer = comp.selectedLayers[s]; break; }
            }
            if (!layer) {
                for (var i = 1; i <= comp.numLayers; i++) {
                    if (seIsCaptionLayer(comp.layer(i))) { layer = comp.layer(i); break; }
                }
            }
            if (!layer) return toJson({ success: false });
            var txt = String(layer.property("ADBE Text Properties").property("ADBE Text Document").value.text);
            var n = seLayerWordCount(layer);
            var wt = n ? seWordTimesRelative(layer, n) : { times: [], synced: false };
            var rel = [];
            var base = layer.inPoint - layer.startTime;
            for (var w = 0; w < wt.times.length; w++) rel.push([wt.times[w][0] - base, wt.times[w][1] - base]);
            return toJson({ success: true, text: txt, duration: layer.outPoint - layer.inPoint, words: rel, synced: wt.synced, name: layer.name });
        } catch (e) {
            return toJson({ success: false, error: e.toString() });
        }
    };

    /**
     * Remove SE animations (only animators named "SE ..." + legacy SE names)
     * payload: { target: "selected" | "all_se" }
     */
    $.global.SE_removeTextAnimation = function (payloadJson) {
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false, error: "Open a composition first." });
            var data = eval("(" + payloadJson + ")");
            var layers = seCollectTextLayers(comp, data.target);
            if (!layers.length) {
                return toJson({ success: false, error: (data.target === "all_se") ? "No SE caption layers in this composition." : "Select one or more text layers first." });
            }
            var layersCleaned = 0, animatorsRemoved = 0;
            app.beginUndoGroup("SE Remove Text Animation");
            for (var L = 0; L < layers.length; L++) {
                if (layers[L].locked) continue;
                var n = seRemoveAnimators(layers[L]);
                if (n > 0) {
                    seSetAnchorGrouping(layers[L], null);   // back to AE defaults
                    layersCleaned++;
                    animatorsRemoved += n;
                }
            }
            app.endUndoGroup();
            return toJson({ success: true, count: layersCleaned, animators: animatorsRemoved });
        } catch (e) {
            try { app.endUndoGroup(); } catch (ignore) {}
            return toJson({ success: false, error: "ExtendScript Error: " + e.toString() });
        }
    };

    /**
     * Create editable caption text layers in After Effects
     * 
     * @param {string} payloadJson JSON string containing:
     *   - captions: array of { index, text, startFrame, endFrame, words: [{word, startFrame, endFrame}] }
     *   - style: { styleSource ("ae_default" | "custom"), font, fontSize, fillColor, strokeColor,
     *              strokeWidth, applyStroke, tracking, alignment, textPosition ("top" | "center" | "bottom"),
     *              layerSpacingEnabled, layerSpacing, safeMargin, bgBox, bgColor, bgOpacity,
     *              (animation is applied separately from the Animate tab) }
     *   - options: { replaceExisting, createGroupNull }
     */
    $.global.SE_createCaptionLayers = function (payloadJson) {
        try {
            if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
                return toJson({
                    success: false,
                    error: "Open or select an After Effects composition first."
                });
            }

            var comp = app.project.activeItem;
            var data;
            
            // Parse payload
            try {
                data = eval("(" + payloadJson + ")");
            } catch (err) {
                return toJson({
                    success: false,
                    error: "Failed to parse caption data: " + err.toString()
                });
            }

            var captions = data.captions || [];
            var style = data.style || {};
            var options = data.options || {};

            if (captions.length === 0) {
                return toJson({
                    success: false,
                    error: "No captions to generate."
                });
            }

            var fps = comp.frameRate;
            var compWidth = comp.width;
            var compHeight = comp.height;
            var compDuration = comp.duration;

            // Start Undo Group
            app.beginUndoGroup("SE Caption Generator");

            // 1. Handle existing captions replacement if requested
            if (options.replaceExisting) {
                seRemoveEmojiLayers(comp);
                for (var r = comp.numLayers; r >= 1; r--) {
                    var l = comp.layer(r);
                    if (l.name === "SE CAPTIONS" || (((l.name.indexOf("SE: ") === 0) || (l.name.indexOf("CAPTION ") === 0)) && (l instanceof TextLayer || l.name.indexOf("[BOX]") !== -1))) {
                        l.remove();
                    }
                }
            }

            // 2. Create organizational parent Null if requested
            var parentNull = null;
            if (options.createGroupNull !== false) {
                parentNull = comp.layers.addNull();
                parentNull.name = "SE CAPTIONS";
                parentNull.guideLayer = true;
                parentNull.label = 11; // Orange label
                parentNull.transform.position.setValue([compWidth / 2, compHeight / 2]);
                parentNull.inPoint = 0;
                parentNull.outPoint = compDuration;
            }

            // Style configuration
            var isAeDefault = (style.styleSource === "ae_default");
            var fillColorRgb = hexToRgb(style.fillColor || "#FFFFFF");
            var strokeColorRgb = hexToRgb(style.strokeColor || "#000000");
            var strokeWidth = (style.strokeWidth !== undefined) ? style.strokeWidth : 4;
            var applyStroke = (style.applyStroke !== undefined) ? !!style.applyStroke : true;
            var fontSize = style.fontSize || 48;
            // Sizes are designed for 1080p; scale for 4K / 720p comps (short side vs 1080)
            if (style.scaleWithComp !== false) {
                fontSize = Math.max(4, Math.round(fontSize * Math.min(compWidth, compHeight) / 1080));
            }
            var fontName = style.font || "";
            var tracking = (style.tracking !== undefined) ? style.tracking : 0;
            var safeMarginRatio = (style.safeMargin !== undefined) ? (style.safeMargin / 100.0) : 0.10;
            var textPosition = (style.textPosition || style.positionMode || "bottom").toLowerCase();
            var alignment = style.alignment || "center"; // "center", "left", "right"
            var layerSpacingEnabled = !!style.layerSpacingEnabled;
            var layerSpacingVal = (style.layerSpacing !== undefined) ? Number(style.layerSpacing) : 10;
            if (isNaN(layerSpacingVal)) layerSpacingVal = 10;
            var highlightWord = !!style.highlightActiveWord;
            var highlightRgb = hexToRgb(style.highlightColor || "#5B8CFF");


            var activeLayers = [];
            var createdCount = 0;

            // 3. Create Text Layers for each caption
            for (var c = 0; c < captions.length; c++) {
                var cap = captions[c];
                if (!cap) continue;

                var rawCaptionText = (cap.text !== null && cap.text !== undefined) ? cap.text : "";
                var captionText = safeCaptionText(rawCaptionText);

                if (!captionText || captionText.length === 0) {
                    continue;
                }

                // Frame-accurate timing calculation
                var inTime = (typeof cap.startFrame === "number") ? (cap.startFrame / fps) : 0;
                var outTime = (typeof cap.endFrame === "number") ? (cap.endFrame / fps) : (inTime + 1.0);

                // Clamp to composition boundaries
                if (inTime < 0) inTime = 0;
                if (outTime > compDuration) outTime = compDuration;
                if (inTime >= outTime) {
                    outTime = inTime + (1.0 / fps); // Minimum 1 frame
                }

                // Create text layer natively (inherits AE Character panel defaults)
                var textLayer = comp.layers.addText(captionText);

                // Layer naming format: "SE: <actual caption text>" (no numbers)
                var cleanNameText = safeTrim(captionText.replace(/\r?\n/g, ' ').replace(/\s+/g, ' '));
                if (!cleanNameText) {
                    cleanNameText = captionText;
                }
                // Layer naming: "SE: text" (default), "SE: 001 - text" or "SE: 00:01:05 - text"
                var namePrefix = "";
                if (options.layerNaming === "number") {
                    var num = String(createdCount + 1);
                    while (num.length < 3) num = "0" + num;
                    namePrefix = num + " - ";
                } else if (options.layerNaming === "timecode") {
                    try {
                        namePrefix = timeToCurrentFormat(inTime, fps) + " - ";
                    } catch (eTc) {
                        namePrefix = inTime.toFixed(2) + "s - ";
                    }
                }
                if (cleanNameText.length > 60) cleanNameText = cleanNameText.substring(0, 57) + "...";
                textLayer.name = "SE: " + namePrefix + cleanNameText;
                textLayer.inPoint = inTime;
                textLayer.outPoint = outTime;
                textLayer.label = 9; // Green label

                // Save the speech timing on the layer (relative to layer start) so the
                // Animate tab can sync word animations to it later, any time.
                if (cap.words && cap.words.length) {
                    try {
                        var wt = [];
                        for (var wi = 0; wi < cap.words.length; wi++) {
                            var cw = cap.words[wi];
                            var wsT = (typeof cw.startFrame === "number") ? (cw.startFrame / fps) : inTime;
                            var weT = (typeof cw.endFrame === "number") ? (cw.endFrame / fps) : (wsT + 0.3);
                            wt.push("[" + (wsT - textLayer.startTime).toFixed(3) + "," + (weT - textLayer.startTime).toFixed(3) + "]");
                        }
                        textLayer.comment = "SE_WORDS:[" + wt.join(",") + "]";
                    } catch (eCm) {}
                }

                // Configure TextDocument
                var sourceTextProp = textLayer.property("Source Text");
                var effectiveFontSize = fontSize;

                if (sourceTextProp) {
                    var textDoc = sourceTextProp.value;

                    if (isAeDefault) {
                        // "AE Default" mode:
                        // Preserve After Effects' current native Character panel text defaults
                        // (Font, Size, Fill Color, Stroke, Tracking remain 100% untouched).
                        try {
                            if (textDoc.fontSize) effectiveFontSize = textDoc.fontSize;
                        } catch (eFs) {}

                        // Set Paragraph Justification if specified
                        if (alignment === "left") {
                            textDoc.justification = ParagraphJustification.LEFT_JUSTIFY;
                        } else if (alignment === "right") {
                            textDoc.justification = ParagraphJustification.RIGHT_JUSTIFY;
                        } else {
                            textDoc.justification = ParagraphJustification.CENTER_JUSTIFY;
                        }

                        // Apply leading if layer spacing is explicitly enabled
                        if (layerSpacingEnabled && layerSpacingVal > 0) {
                            try {
                                textDoc.autoLeading = false;
                                textDoc.leading = (effectiveFontSize * 1.2) + layerSpacingVal;
                            } catch (leadErr) {}
                        }

                        sourceTextProp.setValue(textDoc);

                    } else {
                        // "Custom" mode:
                        // Apply user-configured typography, colors, and stroke
                        textDoc.resetCharStyle();
                        textDoc.text = captionText;
                        textDoc.fontSize = fontSize;
                        effectiveFontSize = fontSize;
                        textDoc.fillColor = fillColorRgb;
                        textDoc.applyFill = true;

                        if (applyStroke && strokeWidth > 0) {
                            textDoc.applyStroke = true;
                            textDoc.strokeColor = strokeColorRgb;
                            textDoc.strokeWidth = strokeWidth;
                            textDoc.strokeOverFill = false;
                        } else {
                            textDoc.applyStroke = false;
                        }

                        textDoc.tracking = tracking;

                        // Justification
                        if (alignment === "left") {
                            textDoc.justification = ParagraphJustification.LEFT_JUSTIFY;
                        } else if (alignment === "right") {
                            textDoc.justification = ParagraphJustification.RIGHT_JUSTIFY;
                        } else {
                            textDoc.justification = ParagraphJustification.CENTER_JUSTIFY;
                        }

                        // Apply resolved font if specified
                        if (fontName) {
                            try {
                                textDoc.font = fontName;
                            } catch (fontErr) {}
                        }

                        // Apply multi-line leading if layer spacing enabled
                        if (layerSpacingEnabled && layerSpacingVal > 0) {
                            try {
                                textDoc.autoLeading = false;
                                textDoc.leading = (effectiveFontSize * 1.2) + layerSpacingVal;
                            } catch (leadErr) {}
                        }

                        sourceTextProp.setValue(textDoc);
                    }
                }

                // Measure rendered bounding box across all lines
                var boxW = effectiveFontSize * 4;
                var boxH = effectiveFontSize * 1.5;
                var boxL = -boxW / 2;
                var boxT = -boxH;
                try {
                    var rect = textLayer.sourceRectAtTime(inTime, false);
                    if (rect && rect.width > 0 && rect.height > 0) {
                        boxW = rect.width;
                        boxH = rect.height;
                        boxL = rect.left;
                        boxT = rect.top;
                    }
                } catch (rectErr) {}

                // Positioning logic: TOP, CENTER, BOTTOM with safe margin
                var anchorX = boxL + (boxW / 2.0);
                var targetX = compWidth / 2.0;

                if (alignment === "left") {
                    anchorX = boxL;
                    targetX = compWidth * safeMarginRatio;
                } else if (alignment === "right") {
                    anchorX = boxL + boxW;
                    targetX = compWidth * (1.0 - safeMarginRatio);
                }

                // Vertical anchor & position
                var anchorY = boxT + boxH; // Bottom of text box
                var targetY = compHeight * (1.0 - safeMarginRatio); // Bottom safe area

                if (textPosition === "top") {
                    anchorY = boxT; // Top of text box
                    targetY = compHeight * safeMarginRatio;
                    if (layerSpacingEnabled) {
                        targetY += layerSpacingVal;
                    }
                } else if (textPosition === "center") {
                    anchorY = boxT + (boxH / 2.0); // Center of text box
                    targetY = compHeight / 2.0;
                } else {
                    // "bottom"
                    anchorY = boxT + boxH;
                    targetY = compHeight * (1.0 - safeMarginRatio);
                    if (layerSpacingEnabled) {
                        targetY -= layerSpacingVal;
                    }
                }

                // Stack overlapping layers vertically if multiple captions are active at same time
                if (c > 0 && activeLayers.length > 0) {
                    var remainingActive = [];
                    for (var a = 0; a < activeLayers.length; a++) {
                        if (activeLayers[a].outTime > inTime) {
                            remainingActive.push(activeLayers[a]);
                        }
                    }
                    activeLayers = remainingActive;

                    if (activeLayers.length > 0 && layerSpacingEnabled) {
                        var stackOffset = (boxH + layerSpacingVal) * activeLayers.length;
                        if (textPosition === "top") {
                            targetY += stackOffset;
                        } else {
                            targetY -= stackOffset;
                        }
                    }
                }

                activeLayers.push({ outTime: outTime, targetY: targetY, height: boxH });

                // Apply Anchor Point and Position
                try {
                    textLayer.transform.anchorPoint.setValue([anchorX, anchorY]);
                    textLayer.transform.position.setValue([targetX, targetY]);
                } catch (posErr) {}

                // Optional: Drop Shadow (improves readability on busy footage)
                if (style.dropShadow) {
                    try {
                        var fx = textLayer.property("ADBE Effect Parade").addProperty("ADBE Drop Shadow");
                        fx.name = "SE Shadow";
                        try { fx.property("ADBE Drop Shadow-0001").setValue(hexToRgb(style.shadowColor || "#000000")); } catch (eS1) {}
                        try {
                            // Drop Shadow opacity is stored 0-255 internally
                            var op = Math.max(0, Math.min(100, Number(style.shadowOpacity) || 60));
                            fx.property("ADBE Drop Shadow-0002").setValue(op * 2.55);
                        } catch (eS2) {}
                        try { fx.property("ADBE Drop Shadow-0003").setValue(135); } catch (eS3) {}
                        try { fx.property("ADBE Drop Shadow-0004").setValue(Number(style.shadowDistance) || 4); } catch (eS4) {}
                        try { fx.property("ADBE Drop Shadow-0005").setValue(Number(style.shadowSoftness) || 12); } catch (eS5) {}
                    } catch (eShadow) {}
                }

                // Optional: Background Box
                // Geometrically locked to rendered text rectangle
                var boxLayer = null;
                if (style.bgBox) {
                    try {
                        boxLayer = comp.layers.addShape();
                        boxLayer.name = textLayer.name + " [BOX]";
                        boxLayer.inPoint = inTime;
                        boxLayer.outPoint = outTime;
                        boxLayer.moveAfter(textLayer);
                        boxLayer.parent = textLayer;

                        // Pin box transform space exactly to parent anchor point and position
                        try {
                            boxLayer.transform.anchorPoint.expression = "parent.transform.anchorPoint;";
                            boxLayer.transform.position.expression = "[0, 0];";
                        } catch (tExpErr) {
                            boxLayer.transform.anchorPoint.setValue([anchorX, anchorY]);
                            boxLayer.transform.position.setValue([0, 0]);
                        }
                        
                        var shapeGroup = boxLayer.property("Contents").addProperty("ADBE Vector Group");
                        var shapeRect = shapeGroup.property("Contents").addProperty("ADBE Vector Shape - Rect");
                        var shapeFill = shapeGroup.property("Contents").addProperty("ADBE Vector Graphic - Fill");
                        
                        var boxColorRgb = hexToRgb(style.bgColor || "#000000");
                        shapeFill.property("Color").setValue(boxColorRgb);
                        shapeFill.property("Opacity").setValue(style.bgOpacity !== undefined ? style.bgOpacity : 60);
                        
                        var padX = (effectiveFontSize * 0.4);
                        var padY = (effectiveFontSize * 0.25);
                        shapeRect.property("Size").expression = "var s = parent.sourceRectAtTime(time, false); [s.width + " + (padX * 2) + ", s.height + " + (padY * 2) + "];";
                        shapeRect.property("Position").expression = "var s = parent.sourceRectAtTime(time, false); [s.left + s.width/2, s.top + s.height/2];";
                        shapeRect.property("Roundness").setValue(8);
                    } catch (boxErr) {}
                }

                // Parent text layer to Null controller if available
                if (parentNull) {
                    try {
                        textLayer.parent = parentNull;
                    } catch (parentErr) {}
                }

                createdCount++;
            }

            app.endUndoGroup();

            return toJson({
                success: true,
                createdCount: createdCount,
                message: "Successfully generated " + createdCount + " caption layers."
            });

        } catch (e) {
            try { app.endUndoGroup(); } catch (ignore) {}
            return toJson({
                success: false,
                error: "ExtendScript Error: " + e.toString()
            });
        }
    };

    /**
     * Render the comp's mixed audio (for precomps, time-remapped or reversed layers).
     * payload: { outputBase (path without extension), start, duration }
     * Other queued render items are paused for this render and restored afterwards.
     */
    $.global.SE_renderCompAudio = function (payloadJson) {
        var rqItem = null;
        var paused = [];
        try {
            var comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) return toJson({ success: false, error: "No active composition to render." });
            var data = eval("(" + payloadJson + ")");
            var rq = app.project.renderQueue;

            for (var q = 1; q <= rq.numItems; q++) {
                try {
                    if (rq.item(q).render) { rq.item(q).render = false; paused.push(q); }
                } catch (eQ) {}
            }

            rqItem = rq.items.add(comp);
            var start = Math.max(0, Number(data.start) || 0);
            var dur = Math.max(1 / comp.frameRate, Math.min(comp.duration - start, Number(data.duration) || comp.duration));
            try { rqItem.timeSpanStart = start; rqItem.timeSpanDuration = dur; } catch (eSpan) {}

            var om = rqItem.outputModule(1);
            var chosen = "", ext = ".wav";
            var templates = [];
            try { templates = om.templates; } catch (eT) {}
            var wanted = [/^wav/i, /wav/i, /^aiff/i, /aiff/i];
            for (var w = 0; w < wanted.length && !chosen; w++) {
                for (var t = 0; t < templates.length; t++) {
                    if (wanted[w].test(templates[t])) { chosen = templates[t]; break; }
                }
            }
            if (chosen) {
                om.applyTemplate(chosen);
                if (/aiff/i.test(chosen)) ext = ".aif";
            } else {
                // AE 2023+: configure WAV output directly
                try { om.setSettings({ "Format": "WAV", "Output Audio": "On" }); chosen = "WAV (settings)"; } catch (eSet) {}
            }
            if (!chosen) {
                rqItem.remove(); rqItem = null;
                return toJson({ success: false, error: "No audio-only Output Module template (WAV or AIFF) found. Select the audio layer itself instead of the whole comp." });
            }

            var outFile = new File(data.outputBase + ext);
            om.file = outFile;
            rq.render();

            var finalFile = om.file;
            try { rqItem.remove(); } catch (eRm) {}
            rqItem = null;
            for (var r = 0; r < paused.length; r++) { try { rq.item(paused[r]).render = true; } catch (eR) {} }

            if (finalFile && finalFile.exists) {
                return toJson({ success: true, filePath: finalFile.fsName, start: start, duration: dur, template: chosen });
            }
            return toJson({ success: false, error: "After Effects finished rendering but no audio file was written." });
        } catch (e) {
            try { if (rqItem) rqItem.remove(); } catch (ignore) {}
            for (var r2 = 0; r2 < paused.length; r2++) { try { app.project.renderQueue.item(paused[r2]).render = true; } catch (eR2) {} }
            return toJson({ success: false, error: "Audio render failed: " + e.toString() });
        }
    };

})();
