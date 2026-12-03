const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;

// پشت پروکسی هاست (Render و ...) آی‌پی واقعی کاربر را درست بخوان
app.set("trust proxy", 1);

app.use(cors());
app.use(express.json({ limit: "5mb" }));


// ================================
// پوشه آهنگ‌ها
// ================================

// اگر هاست دیسک دائمی داد، مسیرش را در DATA_DIR بگذار؛ وگرنه کنار همین فایل ذخیره می‌شود
const DATA_DIR = process.env.DATA_DIR || __dirname;

const uploadsPath = path.join(DATA_DIR, "uploads");

if (!fs.existsSync(uploadsPath)) {
    fs.mkdirSync(uploadsPath, { recursive: true });
}


// ================================
// دیتابیس
// ================================

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(
    path.join(DATA_DIR, "remix-studio.db")
);

db.prepare(`
    CREATE TABLE IF NOT EXISTS remixes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`).run();


// ================================
// آپلود آهنگ
// ================================

const storage = multer.diskStorage({

    destination: (req, file, cb) => {
        cb(null, uploadsPath);
    },

    filename: (req, file, cb) => {

        const ext = path.extname(file.originalname);

        const name = path
            .basename(file.originalname, ext)
            .replace(/[^\p{L}\p{N}_-]/gu, "_")
            .slice(0, 80);

        const uniqueName =
            `${Date.now()}-${name}${ext}`;

        cb(null, uniqueName);
    }

});

const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|webm|opus|weba)$/i;

const upload = multer({
    storage: storage,
    limits: { fileSize: 200 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        // multer نام فایل را latin1 می‌خواند؛ برای نام‌های فارسی به UTF-8 برمی‌گردانیم
        file.originalname = Buffer.from(file.originalname, "latin1").toString("utf8");

        const ok =
            (file.mimetype && file.mimetype.startsWith("audio/")) ||
            AUDIO_EXT.test(file.originalname);

        cb(null, ok);
    }
});


// ================================
// صفحه اصلی
// ================================

// خود سایت (index.html و css و js) از پوشه‌ی public سرو می‌شود
app.use(express.static(path.join(__dirname, "public")));


// ================================
// تست اتصال
// ================================

app.get("/api/test", (req, res) => {

    res.json({
        success: true,
        message: "Backend connection is working"
    });

});


// ================================
// دریافت آهنگ‌ها
// ================================

app.get("/api/songs", (req, res) => {

    fs.readdir(uploadsPath, (err, files) => {

        if (err) {

            return res.status(500).json({
                success: false,
                message: "خطا در خواندن آهنگ‌ها"
            });

        }

        const songs = files
            .filter(file => AUDIO_EXT.test(file))
            .sort()
            .map(file => ({

                id: file,
                name: file.replace(/^\d+-/, ""),
                filename: file,
                url: `/uploads/${encodeURIComponent(file)}`

            }));

        res.json({

            success: true,
            songs: songs

        });

    });

});


// ================================
// آپلود آهنگ‌ها
// ================================

app.post(
    "/api/songs/upload",
    upload.array("songs", 50),
    (req, res) => {

        if (!req.files || req.files.length === 0) {

            return res.status(400).json({

                success: false,
                message: "هیچ آهنگ معتبری ارسال نشده است."

            });

        }

        const songs = req.files.map(file => ({

            id: file.filename,
            name: file.originalname,
            filename: file.filename,
            path: `/uploads/${encodeURIComponent(file.filename)}`,
            url: `/uploads/${encodeURIComponent(file.filename)}`,
            size: file.size

        }));

        res.json({

            success: true,
            message: "آهنگ‌ها با موفقیت آپلود شدند.",
            songs: songs

        });

    }
);


// ================================
// حذف آهنگ
// ================================

app.delete("/api/songs/:id", (req, res) => {

    try {

        // فقط اسم فایل را قبول می‌کنیم
        const filename = path.basename(req.params.id);

        if (!filename || filename !== req.params.id) {

            return res.status(400).json({
                success: false,
                message: "نام فایل نامعتبر است."
            });

        }

        const filePath = path.join(
            uploadsPath,
            filename
        );

        // بررسی وجود فایل
        if (!fs.existsSync(filePath)) {

            return res.status(404).json({
                success: false,
                message: "آهنگ پیدا نشد."
            });

        }

        // حذف فایل واقعی از uploads
        fs.unlinkSync(filePath);

        res.json({

            success: true,
            message: "آهنگ با موفقیت حذف شد."

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({

            success: false,
            message: "خطا در حذف آهنگ."

        });

    }

});


// ================================
// ذخیره ریمیکس
// ================================

app.post("/api/remixes", (req, res) => {

    try {

        const { name, data } = req.body;

        if (!name || !data) {

            return res.status(400).json({

                success: false,
                message: "نام یا اطلاعات ریمیکس ارسال نشده است."

            });

        }

        const result = db.prepare(`
            INSERT INTO remixes (name, data)
            VALUES (?, ?)
        `).run(
            name,
            JSON.stringify(data)
        );

        res.json({

            success: true,
            message: "ریمیکس با موفقیت ذخیره شد.",
            remix: {

                id: result.lastInsertRowid,
                name: name

            }

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({

            success: false,
            message: "خطا در ذخیره ریمیکس."

        });

    }

});


// ================================
// دریافت لیست ریمیکس‌ها
// ================================

app.get("/api/remixes", (req, res) => {

    try {

        const remixes = db.prepare(`
            SELECT id, name, created_at
            FROM remixes
            ORDER BY id DESC
        `).all();

        res.json({

            success: true,
            remixes: remixes

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({

            success: false,
            message: "خطا در دریافت ریمیکس‌ها."

        });

    }

});


// ================================
// دریافت یک ریمیکس
// ================================

app.get("/api/remixes/:id", (req, res) => {

    try {

        const remix = db.prepare(`
            SELECT *
            FROM remixes
            WHERE id = ?
        `).get(req.params.id);

        if (!remix) {

            return res.status(404).json({

                success: false,
                message: "ریمیکس پیدا نشد."

            });

        }

        res.json({

            success: true,

            remix: {

                id: remix.id,
                name: remix.name,
                data: JSON.parse(remix.data),
                created_at: remix.created_at

            }

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({

            success: false,
            message: "خطا در دریافت ریمیکس."

        });

    }

});


// ================================
// حذف ریمیکس
// ================================

app.delete("/api/remixes/:id", (req, res) => {

    try {

        const result = db.prepare(`
            DELETE FROM remixes
            WHERE id = ?
        `).run(req.params.id);

        if (result.changes === 0) {

            return res.status(404).json({

                success: false,
                message: "ریمیکس پیدا نشد."

            });

        }

        res.json({

            success: true,
            message: "ریمیکس حذف شد."

        });

    } catch (error) {

        console.error(error);

        res.status(500).json({

            success: false,
            message: "خطا در حذف ریمیکس."

        });

    }

});


// ================================
// دسترسی به فایل‌های آهنگ
// ================================

app.use(
    "/uploads",
    express.static(uploadsPath)
);


// ================================
// دستیار هوش مصنوعی
// ================================

app.use("/api/ai", require("./ai-route"));


// ================================
// مسیر اشتباه
// ================================

app.use((req, res) => {

    res.status(404).json({

        success: false,
        message: "مسیر موردنظر پیدا نشد."

    });

});


// خطاهای عمومی (آپلود، JSON خراب و ...) همیشه JSON برگردانند
app.use((err, req, res, next) => {

    console.error(err);

    res.status(err.status || 500).json({

        success: false,
        message: err.code === "LIMIT_FILE_SIZE"
            ? "حجم فایل بیش از حد مجاز است."
            : "خطای سرور."

    });

});


// ================================
// اجرای سرور
// ================================

app.listen(PORT, () => {

    console.log("");
    console.log("================================");
    console.log("   REMIX STUDIO BACKEND");
    console.log("================================");
    console.log("");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`Data dir: ${DATA_DIR}`);
    console.log("");

});