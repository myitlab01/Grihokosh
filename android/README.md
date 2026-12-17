# গৃহকোষ — Android Studio Gradle Project

এই `android/` ফোল্ডারটি সম্পূর্ণ **Capacitor + Gradle** ভিত্তিক Android Studio প্রজেক্ট, যা মূল ওয়েব অ্যাপের হুবহু একই UI (`dist/` -> `app/src/main/assets/public/`) নিয়ে নেটিভ Android `.apk` তৈরি করে।

## Android Studio থেকে APK তৈরি করার নিয়ম:
1. **Android Studio** (Narwhal / Meerkat / Ladybug বা নতুন সংস্করণ, JDK 21) ওপেন করে **Open** চাপুন এবং এই `android/` ফোল্ডারটি সিলেক্ট করুন।
2. Gradle Sync স্বয়ংক্রিয়ভাবে সম্পন্ন হবে (প্রজেক্টের সাথে Capacitor Android মডিউল ও ওয়েব অ্যাসেট যুক্ত করা আছে, তাই আলাদাভাবে `npm install` ছাড়াও Gradle চলবে)।
3. **Debug APK** বানাতে:
   - মেনু থেকে **Build > Build Bundle(s) / APK(s) > Build APK(s)** ক্লিক করুন, অথবা
   - টার্মিনালে `android/` ফোল্ডারের ভেতরে রান করুন:
     ```bash
     ./gradlew assembleDebug
     ```
     আউটপুট: `app/build/outputs/apk/debug/app-debug.apk`
4. **Signed Release APK** বানাতে:
   - **Build > Generate Signed Bundle / APK...** থেকে কীস্টোর দিয়ে সাইন করুন, অথবা `android/keystore.properties` যুক্ত করে `./gradlew assembleRelease` রান করুন।

## ওয়েব UI আপডেট করলে Android-এ সিঙ্ক করার নিয়ম:
প্রজেক্টের রুট ফোল্ডার থেকে নিচের কমান্ডটি চালালে নতুন ওয়েব বিল্ড অটোমেটিক `android/app/src/main/assets/public/`-এ কপি হয়ে যাবে:
```bash
npm run cap:sync
```
