
// 1. Select the navigation menu

const navLinks = document.getElementById("navLinks");

// 2. Select the menu button

const menuBtn = document.getElementById("menuBtn");

// 3. Open and close the mobile menu

menuBtn.addEventListener("click", function () {

    navLinks.classList.toggle("active");

});

// 4. Close menu after clicking a navigation link

const navigationItems = navLinks.querySelectorAll("a");

navigationItems.forEach(function (item) {

    item.addEventListener("click", function () {

        navLinks.classList.remove("active");

    });

});

// 5. Automatically update the copyright year

const yearElement = document.getElementById("year");

yearElement.textContent = new Date().getFullYear();

const API_BASE = window.location.port === "5500"
    ? "http://localhost:3000"
    : "";

    // 6. Load the saved profile photo from browser storage (localStorage)

const profilePhoto = document.getElementById("profilePhoto");
const photoFallback = document.getElementById("photoFallback");

function loadProfilePhoto() {
    const savedPhoto = localStorage.getItem("savedProfilePhoto");
    if (savedPhoto) {
        profilePhoto.src = savedPhoto;
        profilePhoto.hidden = false;
        photoFallback.hidden = true;
    } else {
        photoFallback.hidden = false;
    }
}

loadProfilePhoto();

// 7. Upload and save profile photo directly in the browser

const photoInput = document.getElementById("photoInput");
const photoStatus = document.getElementById("photoStatus");

photoInput.addEventListener("change", function () {
    const file = photoInput.files[0];
    if (!file) {
        return;
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        photoStatus.textContent = "Please choose a JPG, PNG or WEBP image.";
        photoStatus.className = "form-status error";
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        photoStatus.textContent = "The image must be 5 MB or smaller.";
        photoStatus.className = "form-status error";
        return;
    }

    const reader = new FileReader();
    reader.onload = function (event) {
        const imageData = event.target.result;
        
        // Browser mein photo save karein
        try {
            localStorage.setItem("savedProfilePhoto", imageData);
        } catch (e) {
            photoStatus.textContent = "Photo dikh rahi hai, par size bada hone ki wajah se save nahi hui.";
        }

        profilePhoto.src = imageData;
        profilePhoto.hidden = false;
        photoFallback.hidden = true;
        photoStatus.textContent = "Profile photo updated.";
        photoStatus.className = "form-status success";
    };

    reader.readAsDataURL(file);
});
        

// 8. Submit contact messages to the backend

const contactForm = document.getElementById("contactForm");
const contactStatus = document.getElementById("contactStatus");

contactForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    contactStatus.textContent = "Sending...";
    contactStatus.className = "form-status";

    const formData = new FormData(contactForm);
    const payload = {
        name: formData.get("name"),
        email: formData.get("email"),
        message: formData.get("message")
    };

    try {
        const response = await fetch(`${API_BASE}/api/contact`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Unable to send message");
        }

        contactForm.reset();
        contactStatus.textContent = data.message;
        contactStatus.className = "form-status success";
    } catch (error) {
        contactStatus.textContent = error.message;
        contactStatus.className = "form-status error";
    }
});
