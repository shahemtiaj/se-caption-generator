/**
 * SE Caption Generator - Gumroad Licensing Configuration
 * 
 * To change your Gumroad Product ID, modify PRO_PRODUCT_ID below.
 */

(function (window) {
    'use strict';

    var LICENSE_CONFIG = {
        // Gumroad Product ID for SE Caption Generator Pro
        PRO_PRODUCT_ID: "g4D7tyQ-Jywr3nfpmYgJdw==",

        // Product Display Name
        PRODUCT_NAME: "SE Caption Generator Pro",

        // Gumroad Official License Verification Endpoint
        GUMROAD_VERIFY_URL: "https://api.gumroad.com/v2/licenses/verify",

        // Offline grace period in days (cached verified license remains valid offline)
        OFFLINE_GRACE_PERIOD_DAYS: 7,

        // Re-check the license with Gumroad in the background at most this often (hours).
        // Re-checks never increase the Gumroad "uses" count.
        REVERIFY_HOURS: 24,

        // Max computers per license key (Gumroad "uses" count). 0 = unlimited.
        // Reset a customer's count from the Gumroad dashboard if they change computers.
        MAX_ACTIVATIONS: 0,

        // Centralized Free Tier Limits Architecture (for unverified / future free tier)
        FREE_LIMITS: {
            maxGenerationsPerDay: 3,
            maxVideoDurationMinutes: 5,
            maxCharactersPerCaption: 32,
            maxCaptionFrames: 60,
            maxWordsPerCaption: 8
        },

        // Gumroad product purchase link for upgrade modal
        GUMROAD_PURCHASE_URL: "https://shahemtiaj.gumroad.com/l/secaptiongenerator"
    };

    window.SE_LICENSE_CONFIG = LICENSE_CONFIG;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = LICENSE_CONFIG;
    }
})(typeof window !== 'undefined' ? window : global);
