// Everything Genie says that is written by code, in English, Hinglish and Hindi. The AI model writes its own text in any language.
export type Lang = "en" | "hinglish" | "hi" | "other";

const HINGLISH = new Set(("mujhe mujhko muje mera mere meri hume humein hamare chahiye chaiye chahie kuch kuchh hai hain hoon hu tha karo kardo karna karke dikhao dikha dikhado dikhaiye "
  + "nahi nahin nhi mat aur bhi kya kyu kyun kaise kaun kaunsa konsa kitna kitne kitni wala wali wale haan haa accha acha achha thik theek bhai yaar teekha tikha meetha mitha sasta sasti "
  + "andar liye batao bata lao laao mangao manga mangwao khana khaana bhookh bhuk dena dedo lena kahan wahi hata hatao jaldi thoda zyada jyada bas abhi raha rahi chalega koi alag doosra dusra "
  + "pehla pehle teesra ek teen paanch wapas rakho daal daalo daldo badal badlo ke ka ki ko se").split(" "));
const ENGLISH = new Set("i the a want please show my me any other for with some give get order can you is are what which options need like under less add make it".split(" "));
// Common words of other Indian languages typed in English letters. They mean "not Hinglish", so the model must match the user itself.
const OTHER = new Set("kavali naaku naku undi unda vaddu cheppu cheppandi ivvu ivvandi enti emi venum enakku irukku vendam beku nanage illa pahije mala amake chai lagbe joie joiye".split(" "));

/** The language of this message. "2" or "yes" says nothing about language, so the previous one is kept. */
export function detectLang(text: string, previous: Lang = "en"): Lang {
  if (/[\u0900-\u097f]/.test(text)) return "hi";
  if (/[\u0980-\u0dff\u0600-\u06ff]/.test(text)) return "other";
  const words = text.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  if (words.filter((w) => OTHER.has(w)).length >= 1 && !words.some((w) => w === "mujhe" || w === "chahiye")) return "other";
  const hinglish = words.filter((w) => HINGLISH.has(w)).length;
  const english = words.filter((w) => ENGLISH.has(w)).length;
  if (hinglish && hinglish >= english) return "hinglish";
  return english || (words.length > 3 && !hinglish) ? "en" : previous;
}

const within = (price?: number, eta?: number, words = [" under ₹", "", " within ", " minutes"]) =>
  `${price ? `${words[0]}${price}${words[1]}` : ""}${eta ? `${words[2]}${eta}${words[3]}` : ""}`;
const STATUS: Record<string, [string, string, string]> = {
  PLACED: ["placed", "place ho gaya hai", "प्लेस हो गया है"], ACCEPTED: ["accepted", "accept ho gaya hai", "स्वीकार हो गया है"],
  PREPARING: ["being cooked", "ban raha hai", "बन रहा है"], OUT_FOR_DELIVERY: ["out for delivery", "raste mein hai", "रास्ते में है"],
  DELIVERED: ["delivered", "deliver ho gaya hai", "डिलीवर हो गया है"], CANCELLED: ["cancelled", "cancel ho gaya hai", "कैंसल हो गया है"],
};

const en = {
  pick: (n: number, q: number) => `${n === 1 ? "I found one option" : `Here are ${n} options`}. ${n === 1 ? "Should I add it" : "Which one should I add"}${q > 1 ? ` (${q} plates)` : ""}?`,
  noMore: "That is everything I found that fits and is safe for you. Want to try another dish?",
  none: (what: string, price?: number, eta?: number) => `I couldn't find ${what || "anything"}${within(price, eta)}.`,
  unsafe: (what: string) => `I found ${what || "matches"}, but none of it is safe for your diet and allergies.`,
  noPlace: (name: string) => `I couldn't find a restaurant called ${name} in your city.`,
  closed: (name: string) => `${name} is closed right now.`,
  nearby: "These are close. Would you like one of them?",
  tryOther: "Would you like to try a different dish, or change the price or time?",
  mood: "What are you in the mood for? For example biryani, dosa, something spicy, or a dessert.",
  whichOption: "Which one? Tap an option or say its number.",
  swapCart: (from: string, item: string) => `Your cart already has food from ${from}, and one order can only come from one restaurant. Should I empty it and add ${item}?`,
  keptCart: "Okay, your cart is unchanged.",
  confirmTwice: (total: number, limit: number) => `Please confirm once more: the total is ₹${total}, above ₹${limit}. Reply "yes" to place it.`,
  placed: (total: number, eta: number) => `Order placed! ₹${total}, about ${eta} minutes.`,
  stale: "That preview is out of date, so I have not ordered. Here is the current one.",
  notOrdered: (why: string) => `I have not ordered: ${why}.`,
  kept: "Okay, I have not placed it. Your cart is still there if you want changes.",
  noCancel: "You have no order to cancel.",
  cancelled: (r: string) => `Your order from ${r} is cancelled.`,
  status: (r: string, s: string, eta: number) => `Your order from ${r} is ${STATUS[s]?.[0]}. Estimated time: ${eta} minutes from ordering.`,
  noOrders: "You have no orders yet.",
  emptied: "Your cart is empty now. What would you like?",
  noUsual: "I don't know your usual yet, because you have no past orders. What would you like?",
  cantAdd: (why: string) => `I can't add that: ${why}. What would you like instead?`,
  howMany: "Your cart is empty. Which dish do you mean?",
  whichLine: (names: string[]) => `Which one do you mean: ${names.join(" or ")}?`,
  swapNone: (r: string) => `${r} has nothing like that which is safe for you. Should I look at another restaurant?`,
  overBudget: (max: number) => `That takes the cart above your limit of ₹${max}. Should I find something cheaper, or say "forget the budget" to lift the limit?`,
  tooSlow: (max: number) => `That takes longer than ${max} minutes. Should I find something faster?`,
  change: (why: string) => `${why}. What would you like to change?`,
  unclear: "I could not finish that. Could you say it more specifically?",
  preview: (r: string) => `Order preview from ${r}:`,
  total: (t: number, eta: number, to: string) => `Total ₹${t}, arriving in about ${eta} minutes to ${to}.`,
  budgetNote: (b: number) => `Above your default budget of ₹${b}`,
  labelNote: (a: string) => `Menus have no ${a} labels, so check with the restaurant`,
  reply: 'Reply "yes" to place it.', replyTwice: 'This is a large order, so I will ask you twice. Reply "yes" to continue.',
  place: (t: number) => `Place order, ₹${t}`, goOn: (t: number) => `Continue with ₹${t}`, yes: "Yes", no: "Not now", add: "Add",
};
type Phrases = typeof en;

const hinglish: Phrases = {
  pick: (n, q) => `${n === 1 ? "Ek option mila" : `Ye ${n} options hain`}. ${n === 1 ? "Add kar doon" : "Kaunsa add karoon"}${q > 1 ? ` (${q} plate)` : ""}?`,
  noMore: "Bas itne hi options mile jo aapke liye safe hain. Koi aur dish try karein?",
  none: (what, p, e) => `${what || "Kuch"}${within(p, e, [" ₹", " ke andar", " ", " minute mein"])} nahi mila.`,
  unsafe: (what) => `${what || "Options"} mile, lekin aapki diet aur allergy ke hisaab se koi safe nahi hai.`,
  noPlace: (n) => `Aapke city mein ${n} naam ka restaurant nahi mila.`,
  closed: (n) => `${n} abhi band hai.`,
  nearby: "Ye milte-julte options hain. Inme se koi chalega?",
  tryOther: "Koi aur dish try karein, ya price ya time badlein?",
  mood: "Kya khane ka mann hai? Jaise biryani, dosa, kuch teekha, ya meetha?",
  whichOption: "Kaunsa? Option par tap karein ya uska number bolein.",
  swapCart: (from, item) => `Cart mein pehle se ${from} ka khana hai, aur ek order ek hi restaurant se ho sakta hai. Cart khali karke ${item} add kar doon?`,
  keptCart: "Theek hai, cart waisa hi hai.",
  confirmTwice: (t, l) => `Ek baar aur confirm karein: total ₹${t} hai, jo ₹${l} se zyada hai. Order karne ke liye "yes" ya "haan" bolein.`,
  placed: (t, e) => `Order ho gaya! ₹${t}, lagbhag ${e} minute lagenge.`,
  stale: "Wo preview purana ho gaya tha, isliye maine order nahi kiya. Ye raha naya.",
  notOrdered: (w) => `Order nahi kiya: ${w}.`,
  kept: "Theek hai, order nahi kiya. Cart waisa hi hai, kuch badalna ho to batao.",
  noCancel: "Cancel karne ke liye koi order nahi hai.",
  cancelled: (r) => `${r} ka order cancel ho gaya.`,
  status: (r, s, e) => `${r} ka order ${STATUS[s]?.[1]}. Order karne se lagbhag ${e} minute lagte hain.`,
  noOrders: "Abhi tak koi order nahi hai.",
  emptied: "Cart khali ho gaya. Kya chahiye?",
  noUsual: "Aapka koi purana order nahi hai, isliye usual nahi pata. Kya chahiye?",
  cantAdd: (w) => `Ye add nahi ho sakta: ${w}. Iski jagah kya chahiye?`,
  howMany: "Cart khali hai. Kaunsi dish ki baat kar rahe hain?",
  whichLine: (n) => `Kaunsa: ${n.join(" ya ")}?`,
  swapNone: (r) => `${r} mein aisa kuch safe nahi hai. Doosre restaurant mein dekhoon?`,
  overBudget: (m) => `Isse cart aapki ₹${m} ki limit se upar ja raha hai. Kuch sasta dhoondoon, ya "forget the budget" bolkar limit hata dein?`,
  tooSlow: (m) => `Isme ${m} minute se zyada lagenge. Kuch jaldi wala dhoondoon?`,
  change: (w) => `${w}. Kya badalna hai?`,
  unclear: "Ye samajh nahi aaya. Thoda aur clearly batayenge?",
  preview: (r) => `${r} se order ka preview:`,
  total: (t, e, to) => `Total ₹${t}, lagbhag ${e} minute mein ${to} pahunchega.`,
  budgetNote: (b) => `Aapke ₹${b} ke usual budget se zyada hai`,
  labelNote: (a) => `Menu mein ${a} ki jaankari nahi hai, restaurant se pooch lein`,
  reply: 'Order karne ke liye "yes" ya "haan" bolein.', replyTwice: 'Ye bada order hai, isliye do baar poochunga. Aage badhne ke liye "yes" ya "haan" bolein.',
  place: (t) => `Order karo, ₹${t}`, goOn: (t) => `Aage badho, ₹${t}`, yes: "Haan", no: "Abhi nahi", add: "Add karo",
};

const hi: Phrases = {
  pick: (n, q) => `${n === 1 ? "एक विकल्प मिला" : `ये ${n} विकल्प हैं`}। ${n === 1 ? "जोड़ दूँ" : "कौन सा जोड़ूँ"}${q > 1 ? ` (${q} प्लेट)` : ""}?`,
  noMore: "आपके लिए सुरक्षित बस इतने ही विकल्प मिले। कोई और डिश देखें?",
  none: (what, p, e) => `${what || "कुछ"}${within(p, e, [" ₹", " के अंदर", " ", " मिनट में"])} नहीं मिला।`,
  unsafe: (what) => `${what || "विकल्प"} मिले, लेकिन आपकी डाइट और एलर्जी के हिसाब से कोई सुरक्षित नहीं है।`,
  noPlace: (n) => `आपके शहर में ${n} नाम का रेस्टोरेंट नहीं मिला।`,
  closed: (n) => `${n} अभी बंद है।`,
  nearby: "ये मिलते-जुलते विकल्प हैं। इनमें से कोई चलेगा?",
  tryOther: "कोई और डिश देखें, या कीमत या समय बदलें?",
  mood: "क्या खाने का मन है? जैसे बिरयानी, डोसा, कुछ तीखा या मीठा?",
  whichOption: "कौन सा? विकल्प पर टैप करें या उसका नंबर बोलें।",
  swapCart: (from, item) => `कार्ट में पहले से ${from} का खाना है, और एक ऑर्डर एक ही रेस्टोरेंट से हो सकता है। कार्ट खाली करके ${item} जोड़ दूँ?`,
  keptCart: "ठीक है, कार्ट वैसा ही है।",
  confirmTwice: (t, l) => `एक बार और पुष्टि करें: कुल ₹${t} है, जो ₹${l} से ज़्यादा है। ऑर्डर करने के लिए "हाँ" बोलें।`,
  placed: (t, e) => `ऑर्डर हो गया! ₹${t}, लगभग ${e} मिनट लगेंगे।`,
  stale: "वह प्रीव्यू पुराना हो गया था, इसलिए मैंने ऑर्डर नहीं किया। यह रहा नया।",
  notOrdered: (w) => `ऑर्डर नहीं किया: ${w}।`,
  kept: "ठीक है, ऑर्डर नहीं किया। कार्ट वैसा ही है, कुछ बदलना हो तो बताइए।",
  noCancel: "कैंसल करने के लिए कोई ऑर्डर नहीं है।",
  cancelled: (r) => `${r} का ऑर्डर कैंसल हो गया।`,
  status: (r, s, e) => `${r} का ऑर्डर ${STATUS[s]?.[2]}। ऑर्डर करने से लगभग ${e} मिनट लगते हैं।`,
  noOrders: "अभी तक कोई ऑर्डर नहीं है।",
  emptied: "कार्ट खाली हो गया। क्या चाहिए?",
  noUsual: "आपका कोई पुराना ऑर्डर नहीं है। क्या चाहिए?",
  cantAdd: (w) => `यह नहीं जोड़ सकता: ${w}। इसकी जगह क्या चाहिए?`,
  howMany: "कार्ट खाली है। किस डिश की बात कर रहे हैं?",
  whichLine: (n) => `कौन सा: ${n.join(" या ")}?`,
  swapNone: (r) => `${r} में ऐसा कुछ सुरक्षित नहीं है। दूसरे रेस्टोरेंट में देखूँ?`,
  overBudget: (m) => `इससे कार्ट आपकी ₹${m} की सीमा से ऊपर जा रहा है। कुछ सस्ता ढूँढूँ?`,
  tooSlow: (m) => `इसमें ${m} मिनट से ज़्यादा लगेंगे। कुछ जल्दी वाला ढूँढूँ?`,
  change: (w) => `${w}। क्या बदलना है?`,
  unclear: "यह समझ नहीं आया। थोड़ा और साफ़ बताएँगे?",
  preview: (r) => `${r} से ऑर्डर का प्रीव्यू:`,
  total: (t, e, to) => `कुल ₹${t}, लगभग ${e} मिनट में ${to} पहुँचेगा।`,
  budgetNote: (b) => `आपके ₹${b} के सामान्य बजट से ज़्यादा है`,
  labelNote: (a) => `मेन्यू में ${a} की जानकारी नहीं है, रेस्टोरेंट से पूछ लें`,
  reply: 'ऑर्डर करने के लिए "हाँ" बोलें।', replyTwice: 'यह बड़ा ऑर्डर है, इसलिए दो बार पूछूँगा। आगे बढ़ने के लिए "हाँ" बोलें।',
  place: (t) => `ऑर्डर करें, ₹${t}`, goOn: (t) => `आगे बढ़ें, ₹${t}`, yes: "हाँ", no: "अभी नहीं", add: "जोड़ें",
};

export const phrases = (lang: Lang): Phrases => ({ en, hinglish, hi, other: en })[lang];
export const replyRule = (lang: Lang) => ({
  en: "Reply in English.",
  hinglish: "The user writes Hinglish (Hindi in English letters). Reply in Hinglish, in English letters. Do not reply in English.",
  hi: "The user writes Hindi. Reply in Hindi, in Devanagari script.",
  other: "Reply in exactly the same language and the same script as the user's latest message, not in English or Hindi.",
})[lang];
