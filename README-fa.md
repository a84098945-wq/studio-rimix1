# راهنمای بالا آوردن RHYTHM LINE روی Render (رایگان)

1. در github.com یک حساب بساز و یک ریپو (پوشه) جدید بساز، مثلاً rhythm-line.
2. همه‌ی فایل‌های این پوشه را در ریپو آپلود کن (دکمه‌ی Add file ← Upload files).
   پوشه‌ی public هم باید با همه‌ی فایل‌هایش آپلود شود.
3. در render.com با حساب GitHub وارد شو ← New ← Web Service ← ریپو را انتخاب کن.
4. تنظیمات (اگر خودش پر نکرد):
   - Build Command:  npm install
   - Start Command:  node server.js
   - Instance Type:  Free
5. در بخش Environment این دو متغیر را اضافه کن:
   - NODE_VERSION = 22
   - OPENAI_API_KEY = کلید OpenAI خودت
6. Deploy را بزن. بعد از چند دقیقه آدرس شبیه rhythm-line.onrender.com می‌گیری.

## نکته‌ها
- فایل .env و فایل‌های *.db را در GitHub نگذار (کلید و داده‌ی خصوصی‌اند).
- روی پلن رایگان، آهنگ‌های آپلودشده و ریمیکس‌های ذخیره‌شده بعد از خوابیدن/ری‌استارت سرور پاک می‌شوند.
- سرور بعد از ۱۵ دقیقه بی‌کاری می‌خوابد؛ اولین ورود بعدی چند ثانیه کند است.
- AI_LIMIT_PER_HOUR (اختیاری) تعداد درخواست هوش مصنوعی هر کاربر در ساعت را تعیین می‌کند (پیش‌فرض ۲۰).
- برای اجرا روی کامپیوتر: npm install سپس npm start و بعد http://localhost:3000
