/**
 * SE Caption Generator - Auto Emoji
 *
 * 1. Picks emojis for captions from the spoken words (offline keyword engine,
 *    English + Bangla + Hindi, phrases, simple stemming, your own keywords).
 * 2. Provides the emoji images:
 *      macOS   -> real Apple emoji, drawn on this Mac from the system font
 *                 (Apple's artwork is never shipped with the extension)
 *      Windows -> Microsoft Fluent 3D emoji (MIT licence), bundled + downloaded
 *                 on demand for rare ones, cached on disk.
 */
(function (window) {
    'use strict';

    // ------------------------------------------------------------------
    // Keyword dictionary: [emoji, weight 1-5, "keywords"]
    //   word          whole word (plurals / -ing / -ed handled automatically)
    //   two words     phrase, matched in order
    //   word*         any word starting with it (Bangla / Hindi suffixes, stems)
    // ------------------------------------------------------------------
    var DICT = [
        // Money & business
        ['💰', 5, 'million,millions,billion,billions,millionaire,billionaire,make money,making money,made money,wealth,wealthy,fortune,rich,richer,richest,profit,profits,profitable,জমি*,টাকা*,টাকার,ধনী,লাখ,কোটি,पैसा*,पैसे,करोड़,लाख'],
        ['💵', 4, 'money,cash,dollar,dollars,bucks,salary,paycheck,income,revenue,earn,earning,earnings,paid,payment,price,prices,cost,costs,afford,budget,taka,বেতন,আয়*,दाम,कमाई'],
        ['🤑', 3, 'get rich,passive income,easy money,free money,cash flow,cashflow'],
        ['💸', 4, 'spend,spending,spent,waste money,expensive,debt,debts,loan,loans,bills,broke,lose money,lost money,খরচ*,ঋণ*'],
        ['📈', 4, 'growth,grow,growing,grew,increase,increased,rising,rise,scale,scaling,boost,double,doubled,triple,tripled,percent,returns,roi,invest,investing,investment,investments,investor,investors,stock,stocks,market growth,equity,বিনিয়োগ*,বৃদ্ধি*,निवेश'],
        ['📉', 4, 'decline,declined,drop,dropped,crash,crashed,fall,falling,decrease,recession,loss,losses,ক্ষতি*'],
        ['💼', 3, 'business,businesses,career,job,jobs,office,company,companies,corporate,entrepreneur,entrepreneurs,client,clients,work,working,worked,ব্যবসা*,চাকরি*,কাজ*,अफिस,नौकरी,व्यापार,काम'],
        ['🤝', 4, 'deal,deals,partner,partners,partnership,agreement,team up,collaborate,collaboration,handshake,trust,negotiate,চুক্তি*,বন্ধুত্ব*'],
        ['🏦', 4, 'bank,banks,banking,mortgage,mortgages,ব্যাংক*'],
        ['💳', 4, 'credit card,credit,debit card,card payment'],
        ['🛒', 4, 'shop,shopping,buy,buying,bought,purchase,store,cart,কেনা*,কিনে*'],
        ['🏷️', 3, 'sale,discount,deal price,offer,coupon,অফার*'],
        ['🧾', 3, 'tax,taxes,receipt,invoice'],
        ['📊', 4, 'data,chart,charts,statistics,stats,analytics,numbers,report,results,research,survey'],
        ['🏢', 3, 'building,buildings,corporation,headquarters,tower'],

        // Property / home / building
        ['🏠', 4, 'house,houses,home,homes,property,properties,real estate,apartment,flat,rent,renting,landlord,tenant,tenants,বাড়ি*,বাসা*,ঘর*,घर'],
        ['🏡', 3, 'dream home,family home,garden,backyard,neighborhood,suburb'],
        ['🔨', 4, 'renovate,renovation,renovations,renovating,build,building it,built,construction,fix,fixing,repair,repairs,flip,flips,flipping'],
        ['🏗️', 4, 'develop,development,developer,construct,constructing'],
        ['🔑', 4, 'key,keys,unlock,the key,access'],

        // Time
        ['⏰', 4, 'time,timing,clock,deadline,alarm,morning,early,late,hours,hour,সময়*,समय'],
        ['⏳', 4, 'wait,waiting,waited,years,decade,decades,patience,patient,long time,someday,eventually,later'],
        ['📅', 3, 'calendar,schedule,date,month,months,week,weeks,weekend,monday,friday,today,tomorrow,yesterday'],
        ['⚡', 4, 'fast,faster,fastest,quick,quickly,speed,speed up,instant,instantly,immediately,energy,electric,power up,দ্রুত*,জলদি'],
        ['🐢', 4, 'slow,slowly,slower,slowest,turtle,ধীর*'],

        // Success / goals
        ['🏆', 5, 'win,winning,won,winner,winners,champion,champions,trophy,victory,best ever,number one,জিত*,সফল*,जीत*'],
        ['🎯', 5, 'goal,goals,target,targets,focus,focused,aim,precise,exactly,strategy,strategies,mission,লক্ষ্য*,লক্ষ*,लक्ष्य'],
        ['🥇', 4, 'first place,gold,first time,top one,best in'],
        ['🚀', 5, 'launch,launched,launching,rocket,skyrocket,blow up,blew up,takeoff,take off,next level,explode,viral,স্টার্টআপ*'],
        ['💯', 4, 'hundred percent,100%,perfect,perfectly,absolutely,totally,for real,guarantee,guaranteed,একশো'],
        ['✅', 4, 'yes,correct,right way,done,check,checked,approved,works,solved,সঠিক*,ঠিক আছে,हाँ'],
        ['❌', 4, 'no way,wrong,mistake,mistakes,fail,failed,failure,never do,don\'t do,stop doing,avoid,ভুল*,गलत'],
        ['⭐', 3, 'star,stars,rating,review,reviews,favorite,favourite,special,তারা'],
        ['✨', 3, 'magic,magical,new,brand new,sparkle,shine,shiny,beautiful,amazing,awesome,wonderful,incredible,নতুন*,সুন্দর*,नया,सुंदर'],
        ['👑', 4, 'king,queen,royal,boss move,legend,legendary,রাজা*,রানী*'],
        ['💎', 4, 'diamond,diamonds,valuable,value,premium,luxury,gem,hidden gem,quality,মূল্য*'],

        // Mind / ideas / learning
        ['💡', 5, 'idea,ideas,tip,tips,hack,hacks,trick,tricks,solution,solutions,insight,realize,realized,figure out,figured out,আইডিয়া*,বুদ্ধি*'],
        ['🧠', 5, 'brain,mind,mindset,think,thinking,thought,smart,smarter,intelligent,psychology,memory,remember,mental,genius,মাথা*,চিন্তা*,दिमाग'],
        ['🤯', 5, 'mind blowing,mind blown,blew my mind,insane,unbelievable,crazy part,shocking,game changer'],
        ['📚', 4, 'book,books,read,reading,study,studying,learn,learning,learned,lesson,lessons,knowledge,course,education,বই*,পড়া*,শিখ*,पढ़*,किताब'],
        ['🎓', 4, 'school,college,university,degree,graduate,graduated,student,students,teacher,class,স্কুল*,কলেজ*,বিশ্ববিদ্যালয়*,ছাত্র*,स्कूल'],
        ['🤫', 5, 'secret,secrets,nobody tells,no one tells,hidden,quiet,don\'t tell,গোপন*,रहस्य'],
        ['🤔', 4, 'why,question,questions,wonder,wondering,curious,confused,maybe,hmm,what if,কেন,কি জানি,क्यों'],
        ['❓', 2, 'what,how,who,which,ask,asked,asking,কী,কিভাবে,কে,प्रश्न'],
        ['📝', 4, 'plan,plans,planning,list,notes,write,writing,wrote,checklist,step by step,steps,লিখ*,পরিকল্পনা*'],
        ['🔍', 4, 'search,find,found,look for,discover,discovered,investigate,research it,খুঁজ*'],
        ['👀', 4, 'look,looking,watch,watching,see,seen,saw,notice,noticed,eyes,check this,check it out,দেখ*,देख*'],
        ['👂', 3, 'listen,listening,hear,heard,শোন*,सुन*'],
        ['🗣️', 4, 'say,said,saying,tell,told,talk,talking,speak,speaking,voice,story,stories,বল*,কথা*,बोल*,बात'],

        // Emotions
        ['❤️', 5, 'love,loved,loving,heart,passion,passionate,care,cares,ভালোবাস*,ভালবাস*,ভালোবাসা,প্রেম*,प्यार,मोहब्बत'],
        ['😊', 3, 'happy,happiness,glad,smile,smiling,enjoy,enjoying,pleasure,grateful,খুশি*,আনন্দ*,खुश*'],
        ['😂', 5, 'laugh,laughing,funny,hilarious,joke,jokes,lol,haha,হাস*,মজা*,हँस*,मज़ा'],
        ['😢', 5, 'sad,sadness,cry,crying,cried,tears,hurt,heartbreak,miss you,দুঃখ*,কান্না*,কাঁদ*,दुख*,रो'],
        ['😡', 5, 'angry,anger,mad,furious,hate,rage,annoyed,রাগ*,গুস্সা,गुस्सा'],
        ['😱', 5, 'scared,scary,fear,afraid,terrified,shock,shocked,horror,panic,nightmare,ভয়*,डर*'],
        ['😮', 3, 'wow,surprised,surprise,whoa,omg,oh my god,really'],
        ['😎', 4, 'cool,confident,confidence,chill,boss,swag,easy peasy,ঠান্ডা মাথা'],
        ['🥰', 4, 'adorable,cute,sweet,lovely'],
        ['😴', 5, 'sleep,sleeping,slept,tired,exhausted,bed,nap,boring,ঘুম*,नींद'],
        ['🥳', 5, 'party,celebrate,celebrating,celebration,birthday,congrats,congratulations,অভিনন্দন*,জন্মদিন*,पार्टी'],
        ['🎉', 4, 'finally,achievement,milestone,anniversary,launch day,হুররে'],
        ['🙏', 4, 'thank,thanks,thank you,grateful,please,pray,prayer,blessed,hope,ধন্যবাদ*,দোয়া*,প্লিজ,धन्यवाद,शुक्रिया'],
        ['😤', 4, 'frustrated,frustrating,stubborn,determined,grind,grinding'],
        ['🥲', 3, 'struggle,struggling,hard times,tough times'],
        ['😅', 4, 'awkward,oops,nervous,embarrassing,embarrassed,phew'],
        ['🤪', 4, 'crazy,silly,wild,weird,pagol,পাগল*'],
        ['🙌', 4, 'amazing news,lets go,let\'s go,hooray,praise,support'],
        ['👏', 4, 'clap,applause,well done,good job,bravo,respect,proud'],
        ['💔', 5, 'broken heart,breakup,break up,divorce,heartbroken,lost love'],
        ['🤞', 4, 'fingers crossed,good luck,luck,lucky,ভাগ্য*,किस्मत'],

        // Body / power / health
        ['💪', 5, 'strong,stronger,strength,power,powerful,heavy lifting,muscle,muscles,workout,discipline,hard work,hardworking,grind,motivation,motivated,শক্তি*,পরিশ্রম*,ताकत,मेहनत'],
        ['🏋️', 4, 'gym,fitness,exercise,training,lift,lifting,weights,ব্যায়াম*,জিম*'],
        ['🏃', 4, 'run,running,ran,runner,marathon,jog,jogging,দৌড়*,दौड़'],
        ['🧘', 4, 'meditate,meditation,calm,relax,relaxing,peace,peaceful,yoga,stress free,শান্তি*,शांति'],
        ['🏥', 4, 'hospital,doctor,doctors,health,healthy,medicine,sick,illness,ডাক্তার*,হাসপাতাল*,স্বাস্থ্য*,डॉक्टर'],
        ['💊', 4, 'pill,pills,drug,drugs,medication,supplement,supplements,ওষুধ*'],
        ['🧑‍💻', 4, 'developer,programmer,coding,code,coder,software,freelance,freelancer,remote work'],

        // Fire / hot / energy
        ['🔥', 5, 'fire,hot,lit,burn,burning,on fire,trending,heat,flame,spicy,crushing it,killing it,আগুন*,ঝাল,आग'],
        ['❄️', 4, 'cold,ice,freeze,frozen,winter,snow,শীত*,ठंड'],
        ['☀️', 4, 'sun,sunny,summer,sunshine,daylight,রোদ*,গরম'],
        ['🌙', 4, 'night,tonight,midnight,moon,evening,রাত*,रात'],
        ['🌧️', 4, 'rain,raining,storm,cloudy,বৃষ্টি*,बारिश'],
        ['🌍', 4, 'world,global,globally,earth,planet,international,country,countries,travel,traveling,পৃথিবী*,বিশ্ব*,দেশ*,दुनिया'],
        ['✈️', 5, 'flight,fly,flying,plane,airport,trip,abroad,vacation,holiday,বিমান*,ভ্রমণ*'],
        ['🚗', 5, 'car,cars,drive,driving,drove,road trip,uber,গাড়ি*,गाड़ी'],
        ['🏖️', 4, 'beach,ocean,sea,island,সমুদ্র*'],
        ['🌱', 4, 'start small,beginning,begin,beginner,beginners,seed,plant,new start,grow slowly,শুরু*'],
        ['🌳', 3, 'tree,trees,forest,nature,গাছ*'],
        ['💧', 3, 'water,drink water,hydrate,পানি*,জল*,पानी'],

        // People / family
        ['🫂', 5, 'family,families,parents,parent,mom and dad,hug,hugs,hugging,support each other,পরিবার*,परिवार'],
        ['👶', 5, 'baby,babies,kid,kids,child,children,son,daughter,বাচ্চা*,শিশু*,ছেলে*,মেয়ে*,बच्चा*,बच्चे'],
        ['💍', 4, 'wife,husband,girlfriend,boyfriend,marriage,married,wedding,engaged,proposal,relationship,বিয়ে*,বউ,স্ত্রী*,স্বামী*,शादी'],
        ['👥', 3, 'people,everyone,everybody,community,audience,followers,customers,crowd,মানুষ*,लोग'],
        ['👋', 4, 'hello,hi,hey,welcome,goodbye,bye,see you,হ্যালো,আসসালামু*,স্বাগতম,नमस्ते'],
        ['🤗', 4, 'friend,friends,friendship,buddy,bro,welcome back,বন্ধু*,दोस्त*'],
        ['👨‍🏫', 3, 'mentor,coach,coaching,teach,teaching,taught,শিক্ষক*'],

        // Tech / media / social
        ['📱', 5, 'phone,phones,iphone,mobile,app,apps,smartphone,instagram,tiktok,social media,মোবাইল*,ফোন*,फोन'],
        ['💻', 4, 'computer,laptop,online,internet,website,websites,digital,email,emails,কম্পিউটার*,ল্যাপটপ*,অনলাইন*'],
        ['🤖', 5, 'ai,artificial intelligence,robot,robots,automation,automate,automated,chatgpt,এআই'],
        ['🎥', 5, 'video,videos,film,filming,movie,movies,camera,record,recording,editing,editor,youtube,content,ভিডিও*,सिनेमा,वीडियो'],
        ['📸', 4, 'photo,photos,picture,pictures,photography,selfie,ছবি*,फोटो'],
        ['🎵', 5, 'music,song,songs,sing,singing,beat,beats,গান*,গাই*,गाना'],
        ['🎮', 5, 'game,games,gaming,gamer,play,playing,video game,গেম*,खेल'],
        ['📢', 4, 'announce,announcement,attention,listen up,marketing,ads,advertising,promote,promotion,বিজ্ঞাপন*'],
        ['📩', 3, 'message,messages,dm,inbox,text me,comment,comments,মেসেজ*'],
        ['🔔', 4, 'subscribe,notification,notifications,bell,remind,reminder'],
        ['🔗', 3, 'link,links,connect,connected,connection'],
        ['🔒', 4, 'safe,safety,secure,security,protect,protected,privacy,lock,locked,নিরাপদ*,সুরক্ষ*'],
        ['⚠️', 5, 'warning,careful,danger,dangerous,risk,risky,beware,red flag,সাবধান*,বিপদ*,खतरा'],
        ['🛑', 5, 'stop,stopped,quit,enough,হল্ট,থাম*,রুক*'],
        ['🆓', 4, 'free,for free,no cost,ফ্রি*,বিনামূল্যে*'],
        ['🎁', 5, 'gift,gifts,bonus,giveaway,present,reward,rewards,উপহার*,गिफ्ट'],

        // Food & drink
        ['🍕', 5, 'pizza,food,eat,eating,ate,hungry,dinner,lunch,খাবার*,খাও*,খেতে,খেয়ে*,खाना'],
        ['☕', 5, 'coffee,tea,cafe,caffeine,চা,কফি*,चाय'],
        ['🍔', 5, 'burger,fast food,junk food'],
        ['🍛', 5, 'rice,curry,biryani,ভাত*,বিরিয়ানি*,তরকারি*'],
        ['🍰', 4, 'cake,dessert,sweet tooth,মিষ্টি*'],

        // Direction / emphasis
        ['👉', 3, 'here is,here\'s,this is how,this is why,next,follow,point'],
        ['👇', 4, 'below,comment below,down below,link below,নিচে*'],
        ['👆', 3, 'above,up there,উপরে*'],
        ['👍', 4, 'good,great,nice,okay,ok,agree,like,likes,ভাল*,ভালো*,अच्छा'],
        ['👎', 4, 'bad,worse,worst,terrible,awful,dislike,খারাপ*,बुरा'],
        ['💬', 3, 'conversation,chat,discuss,discussion,feedback,আলোচনা*'],
        ['🔄', 4, 'repeat,again,cycle,loop,routine,habit,habits,consistent,consistency,every day,daily,প্রতিদিন*,रोज़'],
        ['➕', 3, 'plus,add,added,extra,more'],
        ['🧩', 4, 'puzzle,piece,missing piece,figure it out,problem solving'],
        ['🪜', 4, 'step,ladder,climb,level up,levels'],
        ['🧲', 4, 'attract,attraction,magnet,pull in,draw in'],
        ['🎬', 4, 'action,scene,director,cut,story time,storytime'],
        ['📦', 4, 'package,delivery,product,products,shipping,amazon,প্যাকেজ*'],
        ['🏁', 4, 'finish,finished,finish line,end,the end,complete,completed,শেষ*'],
        ['🙅', 4, 'nope,refuse,refused,reject,rejected,not allowed,না বলা'],
        ['🧐', 4, 'interesting,actually,in fact,fact,facts,truth,the truth,আসলে,সত্য*,सच'],
        ['🤷', 4, 'whatever,who knows,i don\'t know,dunno,জানি না'],
        ['🙈', 4, 'oops,shy,can\'t look,embarrassed'],
        ['🦾', 3, 'upgrade,upgraded,future,technology,tech'],
        ['🌟', 3, 'shine,famous,celebrity,dream,dreams,স্বপ্ন*,सपना'],
        ['🎨', 4, 'design,designer,art,artist,creative,creativity,draw,drawing,paint,আঁক*,ডিজাইন*'],
        ['🛠️', 4, 'tool,tools,setup,set up,system,systems,process,framework,টুল*'],
        ['🧹', 3, 'clean,cleaning,clear out,declutter'],
        ['🐶', 5, 'dog,dogs,puppy,কুকুর*,कुत्ता'],
        ['🐱', 5, 'cat,cats,kitten,বিড়াল*,बिल्ली'],
        ['⚽', 5, 'football,soccer,ball,match,ফুটবল*'],
        ['🏏', 5, 'cricket,ক্রিকেট*,क्रिकेट'],
        ['🕌', 4, 'mosque,masjid,মসজিদ*,ঈদ*,রমজান*,eid,ramadan'],
        ['🎄', 4, 'christmas,xmas']
    ];

    // Words that turn the next feeling around ("not happy")
    var NEGATIONS = { 'not': 1, 'no': 1, 'never': 1, "don't": 1, 'dont': 1, "doesn't": 1, "didn't": 1, "isn't": 1, "wasn't": 1, "aren't": 1, "can't": 1, 'cannot': 1, "won't": 1, 'without': 1 };
    var SENTIMENT = { '😊': 1, '❤️': 1, '😂': 1, '🥳': 1, '👍': 1, '✅': 1, '🏆': 1, '😎': 1 };

    var AMOUNTS = {
        few:      { ratio: 0.18, gapSec: 6.0, minScore: 4 },
        balanced: { ratio: 0.33, gapSec: 3.2, minScore: 3 },
        lots:     { ratio: 0.70, gapSec: 1.2, minScore: 2 }
    };

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------
    function normWord(w) {
        return String(w || '').toLowerCase()
            .replace(/[’‘]/g, "'")
            .replace(/^[\s"“”'«»(\[{¿¡*_~-]+|[\s"“”'«»)\]}.,;:!?…।॥،؟、。！？*_~-]+$/g, '');
    }

    function stems(w) {
        var out = [w];
        if (w.length > 4 && /ies$/.test(w)) out.push(w.slice(0, -3) + 'y');
        if (w.length > 3 && /'s$/.test(w)) out.push(w.slice(0, -2));
        if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) out.push(w.slice(0, -1));
        if (w.length > 4 && /es$/.test(w)) out.push(w.slice(0, -2));
        if (w.length > 5 && /ing$/.test(w)) { out.push(w.slice(0, -3)); out.push(w.slice(0, -3) + 'e'); }
        if (w.length > 4 && /ed$/.test(w)) { out.push(w.slice(0, -2)); out.push(w.slice(0, -1)); }
        if (w.length > 4 && /ly$/.test(w)) out.push(w.slice(0, -2));
        return out;
    }

    function codeOf(glyph) {
        var cps = [];
        var s = String(glyph || '');
        for (var i = 0; i < s.length; i++) {
            var c = s.codePointAt(i);
            if (c > 0xffff) i++;
            if (c === 0xfe0f) continue;            // variation selector: not part of the file name
            cps.push(c.toString(16));
        }
        return cps.join('-');
    }

    // ------------------------------------------------------------------
    // Keyword index (built once, rebuilt when custom keywords change)
    // ------------------------------------------------------------------
    var _index = null, _customKey = null;

    function parseCustom(text) {
        // "money = 💸" or "money, cash = 💸" per line
        var out = [];
        String(text || '').split(/\r?\n/).forEach(function (line) {
            var m = line.match(/^\s*(.+?)\s*[=:→>-]+\s*(\S+)\s*$/);
            if (!m) return;
            var glyph = m[2];
            if (!/[←-⯿〰〽㊗㊙\uD83C-\uDBFF]/.test(glyph)) return;
            out.push([glyph, 6, m[1]]);
        });
        return out;
    }

    function buildIndex(customText) {
        var key = String(customText || '');
        if (_index && _customKey === key) return _index;
        var words = {}, phrases = [], prefixes = [];
        var entries = parseCustom(customText).concat(DICT);
        for (var e = 0; e < entries.length; e++) {
            var glyph = entries[e][0], weight = entries[e][1];
            var keys = entries[e][2].split(',');
            for (var k = 0; k < keys.length; k++) {
                var kw = normWord(keys[k].replace(/\s+/g, ' '));
                if (!kw) continue;
                var item = { g: glyph, w: weight, k: kw, custom: weight >= 6 };
                if (/\*$/.test(keys[k].trim())) {
                    item.k = normWord(keys[k].trim().slice(0, -1));
                    if (item.k.length >= 2) prefixes.push(item);
                } else if (kw.indexOf(' ') >= 0) {
                    item.parts = kw.split(' ');
                    phrases.push(item);
                } else if (!words[kw] || words[kw].w < weight) {
                    words[kw] = item;
                }
            }
        }
        _index = { words: words, phrases: phrases, prefixes: prefixes };
        _customKey = key;
        return _index;
    }

    // ------------------------------------------------------------------
    // Matching
    // ------------------------------------------------------------------
    /**
     * All emoji candidates for one caption, best first.
     * words: [{ word, start, end }] (start/end optional)
     */
    function candidatesFor(words, customText) {
        var idx = buildIndex(customText);
        var toks = words.map(function (w) { return normWord(w.word); });
        var found = {};

        function add(glyph, weight, wi, len, kw) {
            var neg = wi > 0 && NEGATIONS[toks[wi - 1]] && SENTIMENT[glyph];
            if (neg) return;
            var score = weight + (len > 1 ? 1.5 : 0) + Math.min(1, kw.length / 10);
            if (!found[glyph] || found[glyph].score < score) {
                found[glyph] = { glyph: glyph, score: score, wordIndex: wi, keyword: kw };
            }
        }

        for (var i = 0; i < toks.length; i++) {
            var t = toks[i];
            if (!t) continue;

            // Phrases starting here
            for (var p = 0; p < idx.phrases.length; p++) {
                var ph = idx.phrases[p];
                if (ph.parts[0] !== t && stems(t).indexOf(ph.parts[0]) < 0) continue;
                var ok = true;
                for (var q = 1; q < ph.parts.length; q++) {
                    var tq = toks[i + q];
                    if (!tq || (tq !== ph.parts[q] && stems(tq).indexOf(ph.parts[q]) < 0)) { ok = false; break; }
                }
                if (ok) add(ph.g, ph.w, i + ph.parts.length - 1, ph.parts.length, ph.k);
            }

            // Whole words (with stems)
            var st = stems(t);
            for (var s = 0; s < st.length; s++) {
                var hit = idx.words[st[s]];
                if (hit) { add(hit.g, hit.w, i, 1, hit.k); break; }
            }

            // Prefix keywords (Bangla / Hindi suffixes)
            for (var f = 0; f < idx.prefixes.length; f++) {
                var pf = idx.prefixes[f];
                if (t.length >= pf.k.length && t.indexOf(pf.k) === 0) add(pf.g, pf.w - 0.3, i, 1, pf.k);
            }

            // Money amounts: $1.5, 20k, ৳500, 10 million
            if (/^[$€£৳₹]\s?\d/.test(t) || /^\d[\d.,]*\s?(k|m|bn)$/.test(t)) add('💰', 4.5, i, 1, t);
            if (/^\d[\d.,]*%$/.test(t)) add('📈', 3.5, i, 1, t);
        }

        var list = [];
        for (var g in found) if (found.hasOwnProperty(g)) list.push(found[g]);
        list.sort(function (a, b) { return b.score - a.score || a.wordIndex - b.wordIndex; });
        return list;
    }

    /**
     * Choose emojis for a list of captions.
     * captions: [{ start, end, words: [{word,start,end}] }]
     * opts: { amount: few|balanced|lots, custom: "text", sync: bool }
     * Returns an array (same length): null or { glyph, code, wordIndex, time, keyword, score }
     */
    function pick(captions, opts) {
        opts = opts || {};
        var cfg = AMOUNTS[opts.amount] || AMOUNTS.balanced;
        var cands = [];
        for (var c = 0; c < captions.length; c++) {
            var cap = captions[c];
            var list = candidatesFor(cap.words || [], opts.custom);
            if (!list.length) continue;
            var best = list[0];
            if (best.score < cfg.minScore && best.score < 6) continue;
            var w = (cap.words || [])[best.wordIndex];
            var t = (opts.sync !== false && w && isFinite(w.start)) ? w.start : cap.start;
            cands.push({ cap: c, glyph: best.glyph, wordIndex: best.wordIndex, time: t, keyword: best.keyword, score: best.score, alts: list });
        }

        var maxCount = Math.max(1, Math.round(captions.length * cfg.ratio));
        var order = cands.slice().sort(function (a, b) { return b.score - a.score || a.time - b.time; });
        var chosen = [];
        for (var o = 0; o < order.length && chosen.length < maxCount; o++) {
            var cand = order[o];
            var clash = false;
            for (var x = 0; x < chosen.length; x++) {
                var d = Math.abs(chosen[x].time - cand.time);
                if (d < cfg.gapSec) { clash = true; break; }
                if (chosen[x].glyph === cand.glyph && d < Math.max(12, cfg.gapSec * 4)) {
                    // same emoji again soon: try this caption's next idea instead
                    var alt = null;
                    for (var a = 1; a < cand.alts.length; a++) {
                        if (cand.alts[a].glyph !== cand.glyph && cand.alts[a].score >= cfg.minScore + 1) { alt = cand.alts[a]; break; }
                    }
                    if (!alt) { clash = true; break; }
                    cand = { cap: cand.cap, glyph: alt.glyph, wordIndex: alt.wordIndex, keyword: alt.keyword, score: alt.score, alts: cand.alts,
                             time: cand.time };
                    x = -1; // re-check against everything with the new emoji
                }
            }
            if (!clash) chosen.push(cand);
        }

        var out = captions.map(function () { return null; });
        chosen.forEach(function (ch) {
            var capW = (captions[ch.cap].words || [])[ch.wordIndex];
            var time = (opts.sync !== false && capW && isFinite(capW.start)) ? capW.start : captions[ch.cap].start;
            out[ch.cap] = { glyph: ch.glyph, code: codeOf(ch.glyph), wordIndex: ch.wordIndex, time: time, keyword: ch.keyword, score: ch.score };
        });
        return out;
    }

    /** Search for the picker: keywords first, then every emoji name ("mon" -> 💰 💵 🐒 ...) */
    function search(query, limit) {
        var q = normWord(query);
        var max = limit || 48;
        var seen = {}, out = [];
        function push(g) { var c = codeOf(g); if (!seen[c]) { seen[c] = 1; out.push(g); } }
        for (var e = 0; e < DICT.length && out.length < max; e++) {
            if (!q || DICT[e][2].toLowerCase().indexOf(q) >= 0) push(DICT[e][0]);
        }
        if (q && out.length < max) {
            var idx = Assets.fluentIndex();
            for (var code in idx) {
                if (out.length >= max) break;
                var rec = idx[code];
                if (rec && typeof rec !== 'string' && ((rec[1] || '').indexOf(q) >= 0 || (rec[3] || '').indexOf(q) >= 0)) push(rec[2]);
            }
        }
        return out;
    }

    /** Short English name for layer names ("money bag") */
    function nameOf(glyph) {
        var rec = Assets.fluentIndex()[codeOf(glyph)];
        return (rec && typeof rec !== 'string' && rec[1]) ? rec[1] : 'emoji';
    }

    function allGlyphs() {
        var seen = {}, out = [];
        for (var e = 0; e < DICT.length; e++) if (!seen[DICT[e][0]]) { seen[DICT[e][0]] = 1; out.push(DICT[e][0]); }
        return out;
    }

    // ------------------------------------------------------------------
    // Images
    // ------------------------------------------------------------------
    var FLUENT_COMMIT = '1ffb34c752ecf5d402f04cfb4b392c77f57c54bc';
    var FLUENT_CDNS = [
        'https://cdn.jsdelivr.net/gh/microsoft/fluentui-emoji@' + FLUENT_COMMIT + '/',
        'https://raw.githubusercontent.com/microsoft/fluentui-emoji/' + FLUENT_COMMIT + '/'
    ];
    var APPLE_PX = 160;          // largest bitmap size inside Apple Color Emoji

    function nodeReq(name) { try { return require(name); } catch (e) { return null; } }
    var fs = nodeReq('fs'), path = nodeReq('path'), os = nodeReq('os');

    var Assets = {
        _paths: null,
        _appleOk: null,
        _fluentIndex: null,
        _pending: {},
        _badCdn: {},

        platform: function () {
            try { return (window.SE_Bridge && window.SE_Bridge.getPaths().platform) || process.platform; } catch (e) { return 'win32'; }
        },

        /** "apple" on macOS (when the system emoji font draws), otherwise "fluent3d" */
        style: function () {
            if (this.platform() === 'darwin' && this.appleAvailable()) return 'apple';
            return 'fluent3d';
        },

        styleLabel: function () {
            return this.style() === 'apple'
                ? 'Apple emoji - drawn by macOS on this Mac'
                : 'Fluent 3D - Microsoft, free for commercial use (MIT)';
        },

        dirs: function () {
            if (this._paths) return this._paths;
            var ext = '', cache = '';
            try {
                var p = window.SE_Bridge.getPaths();
                ext = p.extensionDir || '';
                cache = p.outputDir || '';
            } catch (e) {}
            if (!ext && path) {
                try { ext = path.resolve(decodeURIComponent(window.location.pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..'); } catch (e2) {}
            }
            if (!cache && os && path) {
                cache = (process.platform === 'darwin')
                    ? path.join(os.homedir(), 'Library', 'Application Support', 'SE Caption Generator')
                    : path.join(process.env.APPDATA || os.homedir(), 'SE Caption Generator');
            }
            this._paths = {
                bundled: path ? path.join(ext, 'assets', 'emoji', 'fluent3d') : '',
                index: path ? path.join(ext, 'assets', 'emoji', 'fluent3d-index.json') : '',
                cacheApple: path ? path.join(cache, 'emoji-cache', 'apple') : '',
                cacheFluent: path ? path.join(cache, 'emoji-cache', 'fluent3d') : ''
            };
            return this._paths;
        },

        _mkdirs: function (d) {
            if (!fs || !d) return;
            try { fs.mkdirSync(d, { recursive: true }); } catch (e) {
                // Node without recursive mkdir
                var parts = d.split(path.sep), cur = parts[0] || path.sep;
                for (var i = 1; i < parts.length; i++) {
                    cur = path.join(cur, parts[i]);
                    try { if (!fs.existsSync(cur)) fs.mkdirSync(cur); } catch (e2) {}
                }
            }
        },

        // ---- Apple (macOS only, rendered locally from the system font) ----
        appleAvailable: function () {
            if (this._appleOk !== null) return this._appleOk;
            this._appleOk = false;
            try {
                if (this.platform() !== 'darwin') return false;
                var c = this._drawApple('🔥', 48);
                if (!c) return false;
                var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                var colored = 0;
                for (var i = 0; i < d.length; i += 16) {
                    if (d[i + 3] > 200 && Math.abs(d[i] - d[i + 1]) > 40) colored++;
                }
                this._appleOk = colored > 10;      // the fire is orange, a fallback glyph would not be
            } catch (e) { this._appleOk = false; }
            return this._appleOk;
        },

        _drawApple: function (glyph, px) {
            var c = document.createElement('canvas');
            var pad = Math.round(px * 0.35);
            c.width = c.height = px + pad * 2;
            var ctx = c.getContext('2d');
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = px + 'px "Apple Color Emoji"';
            ctx.fillText(glyph, c.width / 2, c.height / 2);
            return c;
        },

        /** Crop to the visible pixels and centre on a square canvas */
        _trimSquare: function (src) {
            var ctx = src.getContext('2d');
            var w = src.width, h = src.height;
            var d = ctx.getImageData(0, 0, w, h).data;
            var minX = w, minY = h, maxX = -1, maxY = -1;
            for (var y = 0; y < h; y++) {
                for (var x = 0; x < w; x++) {
                    if (d[(y * w + x) * 4 + 3] > 8) {
                        if (x < minX) minX = x; if (x > maxX) maxX = x;
                        if (y < minY) minY = y; if (y > maxY) maxY = y;
                    }
                }
            }
            if (maxX < 0) return null;
            var bw = maxX - minX + 1, bh = maxY - minY + 1;
            var side = Math.max(bw, bh) + 8;
            var out = document.createElement('canvas');
            out.width = out.height = side;
            out.getContext('2d').drawImage(src, minX, minY, bw, bh, Math.round((side - bw) / 2), Math.round((side - bh) / 2), bw, bh);
            return out;
        },

        _renderAppleFile: function (glyph, file) {
            var c = this._trimSquare(this._drawApple(glyph, APPLE_PX));
            if (!c) throw new Error('Apple emoji could not be drawn: ' + glyph);
            var b64 = c.toDataURL('image/png').split(',')[1];
            var Buf = (typeof Buffer !== 'undefined') ? Buffer : nodeReq('buffer').Buffer;
            fs.writeFileSync(file, Buf.from(b64, 'base64'));
        },

        // ---- Fluent 3D (bundled, or downloaded once and cached) ----
        fluentIndex: function () {
            if (this._fluentIndex) return this._fluentIndex;
            try { this._fluentIndex = JSON.parse(fs.readFileSync(this.dirs().index, 'utf8')); } catch (e) { this._fluentIndex = {}; }
            return this._fluentIndex;
        },

        _download: function (url, file) {
            var https = nodeReq('https');
            return new Promise(function (resolve, reject) {
                if (!https) return reject(new Error('No network module'));
                var req = https.get(url, { timeout: 8000 }, function (res) {
                    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                        res.resume();
                        return Assets._download(res.headers.location, file).then(resolve, reject);
                    }
                    if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
                    var chunks = [];
                    res.on('data', function (d) { chunks.push(d); });
                    res.on('end', function () {
                        try {
                            var Buf = (typeof Buffer !== 'undefined') ? Buffer : nodeReq('buffer').Buffer;
                            var buf = Buf.concat(chunks);
                            if (buf.length < 100 || buf[1] !== 0x50) return reject(new Error('Not a PNG'));
                            fs.writeFileSync(file, buf);
                            resolve(file);
                        } catch (e) { reject(e); }
                    });
                });
                req.on('timeout', function () { req.destroy(new Error('Timed out')); });
                req.on('error', reject);
            });
        },

        _fluentFile: function (code) {
            var self = this, d = this.dirs();
            var bundled = path.join(d.bundled, code + '.png');
            if (fs.existsSync(bundled)) return Promise.resolve(bundled);
            var cached = path.join(d.cacheFluent, code + '.png');
            if (fs.existsSync(cached)) return Promise.resolve(cached);
            var rec = this.fluentIndex()[code];
            var rel = rec && (typeof rec === 'string' ? rec : rec[0]);
            if (!rel) return Promise.reject(new Error('No Fluent image for ' + code));
            this._mkdirs(d.cacheFluent);
            // Try the CDNs in order, skipping one that already failed this session
            var bases = FLUENT_CDNS.filter(function (b) { return !self._badCdn[b]; });
            if (!bases.length) { self._badCdn = {}; bases = FLUENT_CDNS.slice(); }
            var tryAt = function (i) {
                var url = bases[i] + rel.split('/').map(encodeURIComponent).join('/');
                return self._download(url, cached).catch(function (err) {
                    self._badCdn[bases[i]] = true;
                    if (i + 1 < bases.length) return tryAt(i + 1);
                    throw err;
                });
            };
            return tryAt(0);
        },

        /** Image file for one emoji (Promise -> absolute path) */
        fileFor: function (glyph) {
            var code = codeOf(glyph);
            if (!fs || !path) return Promise.reject(new Error('File access is not available.'));
            if (this.style() === 'apple') {
                var d = this.dirs();
                var file = path.join(d.cacheApple, code + '.png');
                if (fs.existsSync(file)) return Promise.resolve(file);
                try {
                    this._mkdirs(d.cacheApple);
                    this._renderAppleFile(glyph, file);
                    return Promise.resolve(file);
                } catch (e) {
                    return this._fluentFile(code);          // emoji newer than this macOS: use Fluent
                }
            }
            return this._fluentFile(code);
        },

        /** Make sure every emoji has an image. Returns { files: {glyph: path}, failed: [glyph] } */
        ensure: function (glyphs, onProgress) {
            var self = this, files = {}, failed = [], list = [], seen = {};
            glyphs.forEach(function (g) { if (g && !seen[g]) { seen[g] = 1; list.push(g); } });
            var i = 0;
            var next = function () {
                if (i >= list.length) return Promise.resolve({ files: files, failed: failed });
                var g = list[i++];
                if (onProgress) onProgress(i, list.length);
                return self.fileFor(g).then(function (f) { files[g] = f; }, function () { failed.push(g); }).then(next);
            };
            return next();
        },

        /** <img> or text for the panel UI, showing the same look that ends up in the video */
        previewHtml: function (glyph, sizePx) {
            var s = sizePx || 22;
            var safe = String(glyph).replace(/[<>&"]/g, '');
            if (this.style() === 'apple') {
                return '<span class="se-emoji-glyph" style="font-size:' + Math.round(s * 0.92) + 'px;line-height:' + s + 'px;font-family:\'Apple Color Emoji\'">' + safe + '</span>';
            }
            var code = codeOf(glyph), d = this.dirs();
            var f = '';
            try {
                var b = path.join(d.bundled, code + '.png'), c = path.join(d.cacheFluent, code + '.png');
                f = fs.existsSync(b) ? b : (fs.existsSync(c) ? c : '');
            } catch (e) {}
            if (f) {
                var url = 'file:///' + f.replace(/\\/g, '/').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');
                return '<img class="se-emoji-img" alt="' + safe + '" src="' + url + '" style="width:' + s + 'px;height:' + s + 'px">';
            }
            return '<span class="se-emoji-glyph" style="font-size:' + Math.round(s * 0.9) + 'px;line-height:' + s + 'px">' + safe + '</span>';
        }
    };

    window.SE_Emoji = {
        DICT: DICT,
        AMOUNTS: AMOUNTS,
        codeOf: codeOf,
        normWord: normWord,
        candidatesFor: candidatesFor,
        pick: pick,
        search: search,
        nameOf: nameOf,
        allGlyphs: allGlyphs,
        parseCustom: parseCustom,
        Assets: Assets
    };

})(window);
