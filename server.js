const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const MAX_JSON_SIZE = 8 * 1024 * 1024;
const PHOTO_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
};

function sendJson(response, statusCode, payload) {
    response.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    });
    response.end(JSON.stringify(payload));
}

function readJson(request) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;

        request.on("data", (chunk) => {
            size += chunk.length;
            if (size > MAX_JSON_SIZE) {
                reject(Object.assign(new Error("Request body is too large"), {
                    statusCode: 413
                }));
                request.destroy();
                return;
            }
            chunks.push(chunk);
        });

        request.on("end", () => {
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
            } catch (error) {
                reject(Object.assign(new Error("Invalid JSON"), {
                    statusCode: 400
                }));
            }
        });

        request.on("error", reject);
    });
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function saveContact(payload) {
    if (!payload || typeof payload !== "object") {
        const error = new Error("A JSON object is required");
        error.statusCode = 400;
        throw error;
    }

    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    const email = typeof payload.email === "string" ? payload.email.trim() : "";
    const message = typeof payload.message === "string" ? payload.message.trim() : "";

    if (!name || !email || !message || !isValidEmail(email)) {
        const error = new Error("Name, valid email and message are required");
        error.statusCode = 400;
        throw error;
    }

    const dataDirectory = path.join(ROOT, "data");
    const messagesFile = path.join(dataDirectory, "messages.json");
    await fs.promises.mkdir(dataDirectory, { recursive: true });

    let messages = [];
    try {
        const existing = await fs.promises.readFile(messagesFile, "utf8");
        messages = JSON.parse(existing);
    } catch (error) {
        if (error.code !== "ENOENT") {
            throw error;
        }
    }

    messages.push({
        name,
        email,
        message,
        createdAt: new Date().toISOString()
    });

    await fs.promises.writeFile(messagesFile, JSON.stringify(messages, null, 2));
}

async function saveProfilePhoto(payload) {
    if (!payload || typeof payload.image !== "string") {
        const error = new Error("An image data URL is required");
        error.statusCode = 400;
        throw error;
    }

    const match = payload.image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!match) {
        const error = new Error("Only JPG, PNG and WEBP images are supported");
        error.statusCode = 400;
        throw error;
    }

    const imageBuffer = Buffer.from(match[2], "base64");
    if (imageBuffer.length === 0 || imageBuffer.length > 5 * 1024 * 1024) {
        const error = new Error("Image must be between 1 byte and 5 MB");
        error.statusCode = 400;
        throw error;
    }

    const extension = PHOTO_TYPES[match[1]];
    const assetsDirectory = path.join(ROOT, "assets");
    const photoPath = path.join(assetsDirectory, `profile-photo.${extension}`);
    await fs.promises.mkdir(assetsDirectory, { recursive: true });

    for (const existingExtension of Object.values(PHOTO_TYPES)) {
        if (existingExtension === extension) {
            continue;
        }
        try {
            await fs.promises.unlink(path.join(assetsDirectory,
                `profile-photo.${existingExtension}`));
        } catch (error) {
            if (error.code !== "ENOENT") {
                throw error;
            }
        }
    }

    await fs.promises.writeFile(photoPath, imageBuffer);
    return `/assets/profile-photo.${extension}?v=${Date.now()}`;
}

async function findProfilePhoto() {
    const assetsDirectory = path.join(ROOT, "assets");
    for (const extension of Object.values(PHOTO_TYPES)) {
        const photoPath = path.join(assetsDirectory, `profile-photo.${extension}`);
        try {
            await fs.promises.access(photoPath);
            return `/assets/profile-photo.${extension}`;
        } catch (error) {
            if (error.code !== "ENOENT") {
                throw error;
            }
        }
    }
    return null;
}

function getStaticPath(urlPath) {
    let pathname;
    try {
        pathname = decodeURIComponent(urlPath.split("?")[0]);
    } catch (error) {
        return null;
    }

    const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
    if (!["index.html", "style.css", "script.js"].includes(relativePath)
        && !relativePath.startsWith("assets/")) {
        return null;
    }

    const resolvedPath = path.resolve(ROOT, relativePath);
    if (resolvedPath !== ROOT && !resolvedPath.startsWith(`${ROOT}${path.sep}`)) {
        return null;
    }
    return resolvedPath;
}

const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

    if (request.method === "OPTIONS") {
        response.writeHead(204, {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
        });
        response.end();
        return;
    }

    if (request.method === "GET" && url.pathname === "/api/health") {
        sendJson(response, 200, { status: "ok" });
        return;
    }

    if (request.method === "GET" && url.pathname === "/api/profile-photo") {
        try {
            const photoUrl = await findProfilePhoto();
            if (!photoUrl) {
                sendJson(response, 404, { error: "Profile photo not found" });
                return;
            }
            sendJson(response, 200, { url: photoUrl });
        } catch (error) {
            sendJson(response, 500, { error: "Unable to read profile photo" });
        }
        return;
    }

    if (request.method === "POST" && url.pathname === "/api/contact") {
        try {
            const payload = await readJson(request);
            await saveContact(payload);
            sendJson(response, 201, { message: "Message saved successfully" });
        } catch (error) {
            sendJson(response, error.statusCode || 500, {
                error: error.statusCode ? error.message : "Unable to save message"
            });
        }
        return;
    }

    if (request.method === "POST" && url.pathname === "/api/profile-photo") {
        try {
            const payload = await readJson(request);
            const photoUrl = await saveProfilePhoto(payload);
            sendJson(response, 200, { url: photoUrl });
        } catch (error) {
            sendJson(response, error.statusCode || 500, {
                error: error.statusCode ? error.message : "Unable to save profile photo"
            });
        }
        return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
        sendJson(response, 405, { error: "Method not allowed" });
        return;
    }

    const staticPath = getStaticPath(url.pathname);
    if (!staticPath) {
        sendJson(response, 400, { error: "Invalid path" });
        return;
    }

    try {
        const contents = await fs.promises.readFile(staticPath);
        const extension = path.extname(staticPath).toLowerCase();
        const contentTypes = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
            ".webp": "image/webp",
            ".svg": "image/svg+xml"
        };
        response.writeHead(200, {
            "Content-Type": contentTypes[extension] || "application/octet-stream"
        });
        response.end(request.method === "HEAD" ? undefined : contents);
    } catch (error) {
        if (error.code === "ENOENT" || error.code === "EISDIR") {
            sendJson(response, 404, { error: "Not found" });
            return;
        }
        sendJson(response, 500, { error: "Unable to read file" });
    }
});

server.listen(PORT, () => {
    console.log(`Portfolio backend running at http://localhost:${PORT}`);
});
