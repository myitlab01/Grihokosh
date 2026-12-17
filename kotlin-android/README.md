# গৃহকোষ — Native Kotlin & Jetpack Compose Android Project

এই ফোল্ডারটিতে সম্পূর্ণ **Kotlin** এবং **Jetpack Compose** দিয়ে তৈরি নেটিভ Android Studio প্রজেক্ট রয়েছে।

## Android Studio-তে রান ও APK তৈরি করার নিয়ম:
1. Android Studio চালু করে **Open** চাপুন এবং এই `kotlin-android` ফোল্ডারটি নির্বাচন করুন।
2. Gradle Sync সম্পন্ন হলে ডিভাইস বা ইমুলেটরে **Run** করুন অথবা **Build > Build Bundle(s) / APK(s) > Build APK(s)** থেকে `.apk` তৈরি করুন।
3. টার্মিনাল থেকে সরাসরি APK বানাতে চাইলে:
   ```bash
   ./gradlew assembleDebug
   ```
   তৈরি হওয়া APK ফাইলটি `app/build/outputs/apk/debug/app-debug.apk` পাথে পাওয়া যাবে।

## ঐচ্ছিক Google লগইন ও ক্লাউড সিঙ্ক:
- অ্যাপটি লগইন ছাড়াই **লোকাল মোডে** সম্পূর্ণ কাজ করে।
- আপনার নিজের Firebase Android প্রজেক্টের সাথে Google Sign-In চালাতে চাইলে Firebase Console থেকে Android অ্যাপ (`com.grihakosh.app`) যুক্ত করে `google-services.json` ফাইলটি `app/` ফোল্ডারে রাখুন।
