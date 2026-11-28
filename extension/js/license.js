/**
 * SE Caption Generator - Production Gumroad Licensing Engine
 * 
 * Implements real Gumroad API license verification (POST /v2/licenses/verify),
 * tamper-resistant local entitlement caching, offline grace period management,
 * and Pro plan feature unlocking.
 */

(function (window) {
    'use strict';

    // Retrieve central configuration
    var CONFIG = (window.SE_LICENSE_CONFIG) || {
        PRO_PRODUCT_ID: "g4D7tyQ-Jywr3nfpmYgJdw==",
        PRODUCT_NAME: "SE Caption Generator Pro",
        GUMROAD_VERIFY_URL: "https://api.gumroad.com/v2/licenses/verify",
        OFFLINE_GRACE_PERIOD_DAYS: 7,
        FREE_LIMITS: {
            maxGenerationsPerDay: 3,
            maxVideoDurationMinutes: 5,
            maxCharactersPerCaption: 32,
            maxCaptionFrames: 60,
            maxWordsPerCaption: 8
        },
        GUMROAD_PURCHASE_URL: "https://shahemtiaj.gumroad.com/l/secaptiongenerator"
    };

    var LicenseManager = {
        CONFIG: CONFIG,
        STORAGE_KEY: "se_caption_lic_v2",
        USAGE_STORAGE_KEY: "se_caption_usage_v2",

        /**
         * Salted HMAC / Hash checksum to ensure local entitlement integrity
         * Prevents users from manually altering localStorage to grant Pro access.
         */
        _machineSecret: function () {
            if (this._secretCache) return this._secretCache;
            var parts = ["SE_PRO_SALT_8941_SECURE"];
            try {
                if (typeof require !== 'undefined') {
                    var os = require('os');
                    parts.push(os.hostname(), os.platform(), os.arch());
                    try { parts.push(os.userInfo().username); } catch (eU) {}
                }
            } catch (eOs) {}
            this._secretCache = parts.join("|");
            return this._secretCache;
        },

        // HMAC-SHA256 bound to this machine (falls back to the legacy hash without Node)
        _signature: function (data) {
            var payload = [data.licenseKey || "", data.plan || "", data.productId || "", data.verifiedAt || "", data.status || ""].join("|");
            try {
                if (typeof require !== 'undefined') {
                    var crypto = require('crypto');
                    return "H2_" + crypto.createHmac('sha256', this._machineSecret()).update(payload).digest('hex');
                }
            } catch (eC) {}
            return this._checksum(data);
        },

        _checksum: function (data) {
            var payload = [
                data.licenseKey || "",
                data.plan || "",
                data.productId || "",
                data.verifiedAt || "",
                data.status || "",
                "SE_PRO_SALT_8941_SECURE"
            ].join("|");

            var hash = 0;
            for (var i = 0; i < payload.length; i++) {
                hash = ((hash << 5) - hash) + payload.charCodeAt(i);
                hash |= 0;
            }
            return "SIG_" + Math.abs(hash).toString(16) + "_" + payload.length;
        },

        /**
         * Cross-environment storage accessor (browser, CEP iframe, Node context)
         */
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
         * Read and cryptographically validate stored license state
         */
        getStoredState: function () {
            try {
                var storage = this._getStorage();
                var raw = storage ? storage.getItem(this.STORAGE_KEY) : null;
                if (!raw) return null;

                var envelope = JSON.parse(raw);
                if (envelope && envelope.data && envelope.sig) {
                    // Check signature integrity
                    if (this._signature(envelope.data) === envelope.sig) {
                        return envelope.data;
                    } else if (this._checksum(envelope.data) === envelope.sig) {
                        // Legacy v1.0 signature: accept once and upgrade to the machine-bound one
                        this.saveState(envelope.data);
                        return envelope.data;
                    } else {
                        // Tampering detected: purge invalid state
                        console.warn("[SE License] Local license integrity check failed. Purging state.");
                        this.deactivate();
                        return null;
                    }
                }
                return null;
            } catch (e) {
                return null;
            }
        },

        /**
         * Save verified license state with cryptographic signature
         */
        saveState: function (data) {
            try {
                var envelope = {
                    data: data,
                    sig: this._signature(data),
                    updatedAt: Date.now()
                };
                var storage = this._getStorage();
                if (storage) {
                    storage.setItem(this.STORAGE_KEY, JSON.stringify(envelope));
                }
            } catch (e) {
                console.error("[SE License] Failed to save license state:", e);
            }
        },

        /**
         * Get today's local generation usage count (resets automatically every calendar day)
         */
        getDailyUsage: function () {
            try {
                var storage = this._getStorage();
                var raw = storage ? storage.getItem(this.USAGE_STORAGE_KEY) : null;
                var today = new Date().toISOString().slice(0, 10);
                if (!raw) return 0;
                var parsed = JSON.parse(raw);
                if (parsed.date === today) {
                    return parsed.count || 0;
                }
                return 0;
            } catch (e) {
                return 0;
            }
        },

        /**
         * Increment local generation usage
         */
        recordGeneration: function () {
            try {
                var storage = this._getStorage();
                var today = new Date().toISOString().slice(0, 10);
                var cur = this.getDailyUsage();
                var updated = { date: today, count: cur + 1 };
                if (storage) {
                    storage.setItem(this.USAGE_STORAGE_KEY, JSON.stringify(updated));
                }
            } catch (e) {}
        },

        /**
         * Get current license and entitlement status
         */
        getStatus: function () {
            var state = this.getStoredState();
            var maxDaily = this.CONFIG.FREE_LIMITS.maxGenerationsPerDay || 3;

            if (!state || !state.licenseKey || (state.plan !== "PRO" && state.plan !== "FREE")) {
                return {
                    isLicensed: false,
                    isPro: false,
                    plan: "NONE",
                    statusText: "Not Licensed",
                    licenseKey: "",
                    dailyGenerations: this.getDailyUsage(),
                    maxDailyGenerations: maxDaily,
                    usageText: this.getDailyUsage() + " / " + maxDaily + " generations used today"
                };
            }

            var now = Date.now();
            var gracePeriodMs = (this.CONFIG.OFFLINE_GRACE_PERIOD_DAYS || 7) * 24 * 60 * 60 * 1000;
            var isWithinGrace = (now - (state.verifiedAt || 0)) <= gracePeriodMs;

            if (!isWithinGrace) {
                return {
                    isLicensed: false,
                    isPro: false,
                    plan: "NONE",
                    statusText: "Re-verification needed - connect to the internet",
                    licenseKey: state.licenseKey,
                    dailyGenerations: this.getDailyUsage(),
                    maxDailyGenerations: maxDaily,
                    usageText: this.getDailyUsage() + " / " + maxDaily + " generations used today",
                    isGraceExpired: true
                };
            }

            if (state.plan === "FREE") {
                return {
                    isLicensed: true,
                    isPro: false,
                    isFree: true,
                    plan: "FREE",
                    statusText: "Free plan",
                    licenseKey: state.licenseKey,
                    productName: state.productName || this.CONFIG.PRODUCT_NAME,
                    verifiedAt: state.verifiedAt,
                    cachedUntil: (state.verifiedAt || 0) + gracePeriodMs,
                    dailyGenerations: this.getDailyUsage(),
                    maxDailyGenerations: maxDaily,
                    usageText: this.getDailyUsage() + " / " + maxDaily + " generations used today"
                };
            }

            return {
                isLicensed: true,
                isPro: true,
                plan: "PRO",
                statusText: "Licensed",
                licenseKey: state.licenseKey,
                productName: state.productName || this.CONFIG.PRODUCT_NAME,
                productId: state.productId || this.CONFIG.PRO_PRODUCT_ID,
                verifiedAt: state.verifiedAt,
                cachedUntil: (state.verifiedAt || 0) + gracePeriodMs,
                dailyGenerations: "Unlimited",
                usageText: "Unlimited"
            };
        },

        /**
         * Real Gumroad License Verification
         * 
         * @param {string} rawKey The license key entered by the user
         * @returns {Promise<Object>} Verification outcome
         */
        /**
         * Real Gumroad License Verification
         * Uses Node.js HTTPS directly in CEP to avoid Chromium CORS and network restrictions.
         * Falls back to XMLHttpRequest in non-Node environments.
         * 
         * @param {string} rawKey The license key entered by the user
         * @returns {Promise<Object>} Verification outcome
         */
        activate: function (rawKey, opts) {
            var self = this;
            opts = opts || {};
            var incrementUses = (opts.increment !== false) ? 'true' : 'false';
            return new Promise(function (resolve, reject) {
                var trimmedKey = (rawKey || "").trim();

                if (!trimmedKey) {
                    if (window.SE_Diagnostics) window.SE_Diagnostics.log("WARN", "License activation rejected: empty key");
                    return reject({
                        userMessage: "Please enter your Gumroad license key.",
                        technicalDetails: "Empty license key string provided."
                    });
                }

                var productId = self.CONFIG.PRO_PRODUCT_ID;
                var endpoint = self.CONFIG.GUMROAD_VERIFY_URL || "https://api.gumroad.com/v2/licenses/verify";
                var timeoutMs = 10000; // 10 seconds timeout

                if (window.SE_Diagnostics) {
                    window.SE_Diagnostics.log("INFO", "Starting Gumroad license verification", {
                        productId: productId,
                        maskedKey: trimmedKey.length > 4 ? ("••••" + trimmedKey.slice(-4)) : "••••"
                    });
                }

                function handleSuccessPurchase(purchase) {
                    // Check if purchase was refunded, disputed, or chargebacked
                    if (purchase.refunded === true) {
                        self.deactivate();
                        if (window.SE_Diagnostics) window.SE_Diagnostics.log("WARN", "License refunded", purchase);
                        return reject({
                            userMessage: "Your license is no longer active.",
                            technicalDetails: "Gumroad reports purchase was refunded on " + (purchase.refunded_at || "unknown date")
                        });
                    }
                    if (purchase.chargebacked === true || purchase.disputed === true) {
                        self.deactivate();
                        if (window.SE_Diagnostics) window.SE_Diagnostics.log("WARN", "License disputed/chargebacked", purchase);
                        return reject({
                            userMessage: "Your license is no longer active.",
                            technicalDetails: "Gumroad reports purchase has an active chargeback or dispute."
                        });
                    }

                    // Verify returned product ID matches our Pro product if present
                    if (purchase.product_id && purchase.product_id !== productId) {
                        if (window.SE_Diagnostics) window.SE_Diagnostics.log("WARN", "License product ID mismatch", { expected: productId, got: purchase.product_id });
                        return reject({
                            userMessage: "License key is for a different product.",
                            technicalDetails: "Expected product_id: " + productId + ", received: " + purchase.product_id
                        });
                    }

                    // Optional activation limit (only checked when this call counted a new use)
                    var maxAct = Number(self.CONFIG.MAX_ACTIVATIONS) || 0;
                    if (maxAct > 0 && incrementUses === 'true' && typeof purchase.uses === 'number' && purchase.uses > maxAct) {
                        if (window.SE_Diagnostics) window.SE_Diagnostics.log("WARN", "License activation limit reached", { uses: purchase.uses, max: maxAct });
                        return reject({
                            userMessage: "This license key has reached its activation limit (" + maxAct + " computers). Contact support to reset it.",
                            technicalDetails: "Gumroad uses count: " + purchase.uses
                        });
                    }

                    // Which option was bought: the "Free" option gives the free plan, everything else Pro
                    var plan = self.planForPurchase(purchase);

                    var newState = {
                        licenseKey: trimmedKey,
                        plan: plan,
                        productId: productId,
                        productName: purchase.product_name || self.CONFIG.PRODUCT_NAME,
                        status: "active",
                        verifiedAt: Date.now(),
                        email: purchase.email || "",
                        saleTimestamp: purchase.sale_timestamp || "",
                        orderNumber: purchase.order_number || ""
                    };

                    self.saveState(newState);
                    if (window.SE_Diagnostics) window.SE_Diagnostics.log("INFO", "License verified and persisted successfully", { plan: plan, variants: purchase.variants || "" });

                    var lim = self.CONFIG.FREE_LIMITS || {};
                    return resolve({
                        success: true,
                        plan: plan,
                        licensed: true,
                        userMessage: plan === "PRO"
                            ? "SE Caption Generator Pro activated successfully!"
                            : "Free plan activated: " + (lim.maxGenerationsPerDay || 3) + " caption generations a day, clips up to " + (lim.maxVideoDurationMinutes || 5) + " minutes. Upgrade to Pro for unlimited.",
                        purchase: purchase
                    });
                }

                function handleOfflineFallback(reasonMsg, techDetail) {
                    var cached = self.getStoredState();
                    if (cached && cached.licenseKey === trimmedKey && (cached.plan === "PRO" || cached.plan === "FREE")) {
                        var gracePeriodMs = (self.CONFIG.OFFLINE_GRACE_PERIOD_DAYS || 7) * 24 * 60 * 60 * 1000;
                        if ((Date.now() - (cached.verifiedAt || 0)) <= gracePeriodMs) {
                            if (window.SE_Diagnostics) window.SE_Diagnostics.log("INFO", "Operating in offline grace mode with cached " + cached.plan + " license");
                            return resolve({
                                success: true,
                                plan: cached.plan,
                                licensed: true,
                                isOfflineGrace: true,
                                userMessage: "Operating in offline grace mode with cached Pro license."
                            });
                        }
                    }

                    if (window.SE_Diagnostics) window.SE_Diagnostics.log("WARN", "License verification failed: " + reasonMsg, { details: techDetail });
                    return reject({
                        userMessage: reasonMsg,
                        technicalDetails: techDetail
                    });
                }

                // Primary path: Use Node.js HTTPS (bypasses Chromium CORS and sandbox restrictions in CEP)
                var hasNodeHttps = false;
                try {
                    if (typeof require !== 'undefined') {
                        var https = require('https');
                        var querystring = require('querystring');
                        if (https && querystring) {
                            hasNodeHttps = true;

                            var postPayload = querystring.stringify({
                                product_id: productId,
                                license_key: trimmedKey,
                                increment_uses_count: incrementUses
                            });

                            var BufClass = (typeof Buffer !== 'undefined') ? Buffer : (typeof require !== 'undefined' ? require('buffer').Buffer : null);
                            var payloadLength = BufClass ? BufClass.byteLength(postPayload) : unescape(encodeURIComponent(postPayload)).length;

                            var req = https.request({
                                hostname: 'api.gumroad.com',
                                path: '/v2/licenses/verify',
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/x-www-form-urlencoded',
                                    'Content-Length': payloadLength,
                                    'User-Agent': 'SE-Caption-Generator-CEP/1.0'
                                },
                                timeout: timeoutMs
                            }, function (res) {
                                var resBody = '';
                                res.on('data', function (chunk) { resBody += chunk; });
                                res.on('end', function () {
                                    var parsed = null;
                                    try {
                                        parsed = JSON.parse(resBody);
                                    } catch (eParse) {
                                        return reject({
                                            userMessage: "Unexpected response format from Gumroad server.",
                                            technicalDetails: "HTTP " + res.statusCode + " - " + resBody.slice(0, 300)
                                        });
                                    }

                                    if (parsed && parsed.success === true) {
                                        return handleSuccessPurchase(parsed.purchase || {});
                                    } else {
                                        var rawMsg = (parsed && parsed.message) ? parsed.message : "Invalid license key.";
                                        var friendlyMsg = "Invalid license key.";
                                        if (/refund|disabled|cancelled/i.test(rawMsg)) {
                                            friendlyMsg = "Your license is no longer active.";
                                        } else if (/does not exist/i.test(rawMsg)) {
                                            friendlyMsg = "Invalid license key.";
                                        }
                                        return reject({
                                            userMessage: friendlyMsg,
                                            technicalDetails: "Gumroad API response: " + rawMsg + " (HTTP " + res.statusCode + ")"
                                        });
                                    }
                                });
                            });

                            req.on('error', function (err) {
                                handleOfflineFallback("Network unavailable. Please check your internet connection.", "Node HTTPS error: " + err.message);
                            });

                            req.on('timeout', function () {
                                req.destroy();
                                handleOfflineFallback("License verification timed out. Please try again.", "Request exceeded " + timeoutMs + "ms timeout");
                            });

                            req.write(postPayload);
                            req.end();
                            return;
                        }
                    }
                } catch (eNode) {
                    hasNodeHttps = false;
                }

                // Fallback: XMLHttpRequest for non-Node browser dev/testing
                try {
                    var params = new URLSearchParams();
                    params.append("product_id", productId);
                    params.append("license_key", trimmedKey);
                    params.append("increment_uses_count", incrementUses);

                    var xhr = new XMLHttpRequest();
                    xhr.open("POST", endpoint, true);
                    xhr.setRequestHeader("Content-Type", "application/x-www-form-urlencoded");
                    xhr.timeout = timeoutMs;

                    xhr.onload = function () {
                        var responseText = xhr.responseText || "";
                        var parsed = null;

                        try {
                            parsed = JSON.parse(responseText);
                        } catch (e) {
                            return reject({
                                userMessage: "Unexpected response format from Gumroad server.",
                                technicalDetails: "HTTP " + xhr.status + " - " + responseText.slice(0, 300)
                            });
                        }

                        if (parsed && parsed.success === true) {
                            return handleSuccessPurchase(parsed.purchase || {});
                        } else {
                            var rawMsg = (parsed && parsed.message) ? parsed.message : "Invalid license key.";
                            var friendlyMsg = "Invalid license key.";
                            if (/refund|disabled|cancelled/i.test(rawMsg)) {
                                friendlyMsg = "Your license is no longer active.";
                            }
                            return reject({
                                userMessage: friendlyMsg,
                                technicalDetails: "Gumroad API response: " + rawMsg + " (HTTP " + xhr.status + ")"
                            });
                        }
                    };

                    xhr.onerror = function () {
                        handleOfflineFallback("Network unavailable. Please check your internet connection.", "XHR network error connecting to " + endpoint);
                    };

                    xhr.ontimeout = function () {
                        handleOfflineFallback("Connection timed out. Please try again.", "XHR request exceeded " + timeoutMs + "ms");
                    };

                    xhr.send(params.toString());
                } catch (sendErr) {
                    handleOfflineFallback("Failed to send license verification request.", sendErr.message);
                }
            });
        },

        /**
         * Silent background re-verification of a stored license.
         * Runs at most every REVERIFY_HOURS, never increases the Gumroad use count,
         * and keeps the offline grace period when there is no internet.
         * Resolves to { checked: bool, ok: bool, message }.
         */
        revalidate: function (force) {
            var self = this;
            return new Promise(function (resolve) {
                var state = self.getStoredState();
                if (!state || !state.licenseKey || (state.plan !== "PRO" && state.plan !== "FREE")) {
                    return resolve({ checked: false, ok: false });
                }
                var everyMs = (Number(self.CONFIG.REVERIFY_HOURS) || 24) * 3600 * 1000;
                if (!force && (Date.now() - (state.verifiedAt || 0)) < everyMs) {
                    return resolve({ checked: false, ok: true });
                }
                self.activate(state.licenseKey, { increment: false })
                    .then(function (res) {
                        resolve({ checked: true, ok: true, offline: !!res.isOfflineGrace, message: res.userMessage });
                    })
                    .catch(function (err) {
                        // Only a definite "invalid / refunded" answer removes the license;
                        // network problems keep the cached license until the grace period ends.
                        var msg = (err && err.userMessage) || "";
                        var definite = /no longer active|Invalid license|different product/i.test(msg);
                        if (definite) self.deactivate();
                        resolve({ checked: true, ok: false, removed: definite, message: msg });
                    });
            });
        },

        /**
         * Plan for a Gumroad purchase. The product has a "Free" ($0+) and a "Pro" option;
         * the option name comes back in purchase.variants, e.g. "(SE Caption Generator Free)".
         */
        planForPurchase: function (purchase) {
            var v = String((purchase && (purchase.variants || purchase.variant)) || "").toLowerCase();
            if (/\bfree\b/.test(v)) return "FREE";
            if (/\bpro\b/.test(v)) return "PRO";
            var price = Number(purchase && purchase.price);
            if (isFinite(price) && price <= 0) return "FREE";
            return "PRO";
        },

        /**
         * Local Deactivation on this machine
         */
        deactivate: function () {
            try {
                var storage = this._getStorage();
                if (storage) {
                    storage.removeItem(this.STORAGE_KEY);
                }
                return { success: true, message: "License deactivated on this machine." };
            } catch (e) {
                return { success: false, error: e.message };
            }
        },

        /**
         * Check whether caption generation is permitted based on license status
         * 
         * PRO users receive 100% UNLIMITED access.
         * Unlicensed users receive limit notice prompting activation.
         */
        checkGenerationLimits: function (checkParams) {
            var status = this.getStatus();

            // PRO Users: ZERO artificial restrictions
            if (status.isPro) {
                return {
                    allowed: true,
                    isPro: true,
                    plan: "PRO"
                };
            }

            // Free plan: a few generations a day, short clips
            if (status.isFree) {
                var lim = this.CONFIG.FREE_LIMITS || {};
                var maxDaily = lim.maxGenerationsPerDay || 3;
                var maxMin = lim.maxVideoDurationMinutes || 5;
                var dur = Number(checkParams && checkParams.videoDurationSec) || 0;
                if (this.getDailyUsage() >= maxDaily) {
                    return {
                        allowed: false, isUpgradeRequired: true, plan: "FREE",
                        reason: "You've used today's " + maxDaily + " free caption generations. Upgrade to Pro for unlimited captions, or come back tomorrow."
                    };
                }
                if (dur > maxMin * 60 + 0.5) {
                    return {
                        allowed: false, isUpgradeRequired: true, plan: "FREE",
                        reason: "The free plan captions clips up to " + maxMin + " minutes. Use the work area for a shorter part, or upgrade to Pro for any length."
                    };
                }
                return { allowed: true, isPro: false, plan: "FREE" };
            }

            // Not activated
            return {
                allowed: false,
                requiresLicense: true,
                isUpgradeRequired: true,
                plan: "NONE",
                reason: "A valid SE Caption Generator Pro license key is required to generate captions.",
                technicalDetails: "Current status: " + status.statusText + " (Plan: NONE)"
            };
        }
    };

    window.SE_LicenseManager = LicenseManager;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = LicenseManager;
    }
})(typeof window !== 'undefined' ? window : global);
