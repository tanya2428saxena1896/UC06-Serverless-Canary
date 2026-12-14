
/* ==================================================
   UC06 SERVERLESS CANARY
   FeedbackHub - Complete Frontend JavaScript
================================================== */

document.addEventListener("DOMContentLoaded", () => {

    // 1. CONFIGURATION

    const API_BASE_URL = (window.APP_CONFIG?.API_BASE_URL || "")
        .trim()
        .replace(/\/+$/, "");

    const USE_DEMO_DATA =
        window.APP_CONFIG?.USE_DEMO_DATA === true ||
        !API_BASE_URL;

    const STORAGE_KEY = "uc06_feedback_data";

    // 2. DEMO DATA

    const sampleFeedback = [
        {
            id: "demo-101",
            studentId: "STU001",
            faculty: "Dr. Sharma",
            subject: "Data Structures",
            rating: 5,
            comments: "Excellent teaching and clear explanations.",
            createdAt: new Date().toISOString()
        },
        {
            id: "demo-102",
            studentId: "STU002",
            faculty: "Prof. Verma",
            subject: "Database Management",
            rating: 4,
            comments: "Very helpful lectures.",
            createdAt: new Date().toISOString()
        },
        {
            id: "demo-103",
            studentId: "STU003",
            faculty: "Dr. Singh",
            subject: "Operating Systems",
            rating: 3,
            comments: "Teaching can be more interactive.",
            createdAt: new Date().toISOString()
        }
    ];

    let feedbackList = [];

    if (USE_DEMO_DATA) {
        try {
            const savedData = localStorage.getItem(STORAGE_KEY);

            feedbackList = savedData
                ? JSON.parse(savedData)
                : [];

            if (!Array.isArray(feedbackList)) {
                feedbackList = [];
            }

            if (feedbackList.length === 0) {
                feedbackList = [...sampleFeedback];
                saveDemoData();
            }

        } catch (error) {
            feedbackList = [...sampleFeedback];
            saveDemoData();
        }
    }

    function saveDemoData() {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(feedbackList)
        );
    }

    // 3. COMMON HELPERS

    function getElement(id) {
        return document.getElementById(id);
    }

    function setText(id, value) {
        const element = getElement(id);

        if (element) {
            element.textContent = value;
        }
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(
            /[&<>"']/g,
            char => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            })[char]
        );
    }

    function showToast(message, type = "success") {
        const toast = getElement("toast");

        if (!toast) return;

        toast.textContent = message;
        toast.className = `toast show ${type}`;

        setTimeout(() => {
            toast.classList.remove("show");
        }, 3000);
    }

    function formatDate(date) {
        if (!date) return "N/A";

        return new Date(date).toLocaleDateString(
            "en-IN",
            {
                day: "2-digit",
                month: "short",
                year: "numeric"
            }
        );
    }

    function getStars(rating) {
        const value = Math.max(
            0,
            Math.min(5, Number(rating) || 0)
        );

        return "★".repeat(value) +
            "☆".repeat(5 - value);
    }

    // 4. API REQUEST HANDLER

    async function apiRequest(path, options = {}) {

        const response = await fetch(
            `${API_BASE_URL}${path}`,
            {
                ...options,
                headers: {
                    "Content-Type": "application/json",
                    ...options.headers
                }
            }
        );

        let result = {};
        const rawText = await response.text();

        if (rawText) {
            try {
                result = JSON.parse(rawText);
            } catch {
                throw new Error("Invalid server response.");
            }
        }

        if (!response.ok) {
            throw new Error(
                result.message || `API request failed (${response.status}).`
            );
        }

        if (typeof result.body === "string") {
            try {
                return JSON.parse(result.body);
            } catch {
                return result.body;
            }
        }

        return result.body ?? result;
    }

    // 5. NAVIGATION

    const pageTitles = {
        dashboard: "Dashboard Overview",
        submit: "Submit Feedback",
        feedback: "Manage Feedback",
        analytics: "Feedback Analytics"
    };

    function showPage(pageId) {

        document.querySelectorAll(".page-section").forEach(
            section => {
                section.classList.toggle(
                    "active",
                    section.id === pageId
                );
            }
        );

        document.querySelectorAll(".nav-link").forEach(
            link => {
                link.classList.toggle(
                    "active",
                    link.dataset.page === pageId
                );
            }
        );

        setText(
            "page-title",
            pageTitles[pageId] || "Dashboard"
        );
    }

    document.querySelectorAll(".nav-link").forEach(link => {
        link.addEventListener("click", () => {
            showPage(link.dataset.page);
        });
    });

    document.querySelectorAll("[data-go]").forEach(button => {
        button.addEventListener("click", () => {
            showPage(button.dataset.go);
        });
    });

    // 6. DASHBOARD

    function renderDashboard() {

        const total = feedbackList.length;

        const average = total
            ? (
                feedbackList.reduce(
                    (sum, item) =>
                        sum + Number(item.rating || 0),
                    0
                ) / total
            ).toFixed(1)
            : "0.0";

        const positive = feedbackList.filter(
            item => Number(item.rating) >= 4
        ).length;

        const subjects = new Set(
            feedbackList.map(item => item.subject)
        ).size;

        setText("total-feedback", total);
        setText("average-rating", average);
        setText("positive-feedback", positive);
        setText("total-subjects", subjects);

        const recentBody = getElement(
            "recent-feedback-body"
        );

        if (!recentBody) return;

        const recent = [...feedbackList]
            .sort(
                (a, b) =>
                    new Date(b.createdAt) -
                    new Date(a.createdAt)
            )
            .slice(0, 5);

        recentBody.innerHTML = recent.length
            ? recent.map(item => `
                <tr>
                    <td>${escapeHTML(item.studentId)}</td>
                    <td>${escapeHTML(item.faculty)}</td>
                    <td>${escapeHTML(item.subject)}</td>
                    <td class="rating-stars">
                        ${getStars(item.rating)}
                    </td>
                    <td>${formatDate(item.createdAt)}</td>
                </tr>
            `).join("")
            : `
                <tr>
                    <td colspan="5" class="empty-state">
                        No feedback available yet.
                    </td>
                </tr>
            `;
    }

    // 7. MANAGE FEEDBACK

    function renderFeedbackTable() {

        const tableBody = getElement(
            "feedback-table-body"
        );

        if (!tableBody) return;

        const search = (
            getElement("search-feedback")?.value || ""
        ).toLowerCase().trim();

        const selectedRating =
            getElement("filter-rating")?.value || "";

        const filtered = feedbackList.filter(item => {

            const searchableText = [
                item.studentId,
                item.faculty,
                item.subject,
                item.comments
            ].join(" ").toLowerCase();

            return searchableText.includes(search) &&
                (
                    !selectedRating ||
                    String(item.rating) === selectedRating
                );
        });

        tableBody.innerHTML = filtered.length
            ? filtered.map(item => `
                <tr>
                    <td>${escapeHTML(item.studentId)}</td>
                    <td>${escapeHTML(item.faculty)}</td>
                    <td>${escapeHTML(item.subject)}</td>
                    <td class="rating-stars">
                        ${getStars(item.rating)}
                    </td>
                    <td>${escapeHTML(item.comments)}</td>
                    <td>
                        <button
                            type="button"
                            class="action-btn edit-btn"
                            data-action="edit"
                            data-id="${escapeHTML(item.id)}">
                            Edit
                        </button>

                        <button
                            type="button"
                            class="action-btn delete-btn"
                            data-action="delete"
                            data-id="${escapeHTML(item.id)}">
                            Delete
                        </button>
                    </td>
                </tr>
            `).join("")
            : `
                <tr>
                    <td colspan="6" class="empty-state">
                        No feedback records found.
                    </td>
                </tr>
            `;
    }

    getElement("search-feedback")?.addEventListener(
        "input",
        renderFeedbackTable
    );

    getElement("filter-rating")?.addEventListener(
        "change",
        renderFeedbackTable
    );

    // 8. SUBMIT FEEDBACK

    const feedbackForm = getElement("feedback-form");

    feedbackForm?.addEventListener(
        "submit",
        async event => {

            event.preventDefault();

            const newFeedback = {
                studentId: getElement("studentId").value.trim(),
                faculty: getElement("faculty").value.trim(),
                subject: getElement("subject").value.trim(),
                rating: Number(getElement("rating").value),
                comments: getElement("comments").value.trim()
            };

            if (
                !newFeedback.studentId ||
                !newFeedback.faculty ||
                !newFeedback.subject ||
                !newFeedback.comments ||
                !Number.isInteger(newFeedback.rating) ||
                newFeedback.rating < 1 ||
                newFeedback.rating > 5
            ) {
                showToast(
                    "Please fill all required fields with a rating between 1 and 5.",
                    "error"
                );
                return;
            }

            try {

                if (USE_DEMO_DATA) {

                    feedbackList.unshift({
                        ...newFeedback,
                        id: crypto.randomUUID(),
                        createdAt: new Date().toISOString()
                    });

                    saveDemoData();

                } else {

                    await apiRequest("/feedback", {
                        method: "POST",
                        body: JSON.stringify(newFeedback)
                    });

                }

                feedbackForm.reset();

                await loadFeedback();

                showToast(
                    "Feedback submitted successfully!"
                );

                showPage("dashboard");

            } catch (error) {
                console.error(error);
                showToast(error.message, "error");
            }
        }
    );

    // 9. EDIT FEEDBACK

    const editModal = getElement("edit-modal");
    const editForm = getElement("edit-feedback-form");

    async function openEditModal(id) {

        let item = null;

        if (USE_DEMO_DATA) {
            item = feedbackList.find(
                feedback => feedback.id === id
            );
        } else {
            try {
                item = await apiRequest(
                    `/feedback/${encodeURIComponent(id)}`
                );
            } catch (error) {
                console.error(error);
                showToast(error.message, "error");
                return;
            }
        }

        if (!item) return;

        getElement("edit-id").value = item.id;
        getElement("edit-faculty").value = item.faculty;
        getElement("edit-subject").value = item.subject;
        getElement("edit-rating").value = item.rating;
        getElement("edit-comments").value = item.comments;

        if (editModal) {
            editModal.style.display = "flex";
            editModal.setAttribute("aria-hidden", "false");
        }
    }

    function closeEditModal() {

        if (editModal) {
            editModal.style.display = "none";
            editModal.setAttribute("aria-hidden", "true");
        }
    }

    getElement("close-modal")?.addEventListener(
        "click",
        closeEditModal
    );

    getElement("cancel-edit")?.addEventListener(
        "click",
        closeEditModal
    );

    editForm?.addEventListener(
        "submit",
        async event => {

            event.preventDefault();

            const id = getElement("edit-id").value;

            const updatedData = {
                faculty: getElement("edit-faculty").value.trim(),
                subject: getElement("edit-subject").value.trim(),
                rating: Number(getElement("edit-rating").value),
                comments: getElement("edit-comments").value.trim()
            };

            if (
                !updatedData.faculty ||
                !updatedData.subject ||
                !updatedData.comments ||
                !Number.isInteger(updatedData.rating) ||
                updatedData.rating < 1 ||
                updatedData.rating > 5
            ) {
                showToast(
                    "Please provide valid faculty, subject, comments, and rating (1-5).",
                    "error"
                );
                return;
            }

            try {

                if (USE_DEMO_DATA) {

                    feedbackList = feedbackList.map(item =>
                        item.id === id
                            ? { ...item, ...updatedData }
                            : item
                    );

                    saveDemoData();

                } else {

                    await apiRequest(
                        `/feedback/${encodeURIComponent(id)}`,
                        {
                            method: "PUT",
                            body: JSON.stringify(updatedData)
                        }
                    );

                }

                closeEditModal();

                await loadFeedback();

                showToast("Feedback updated successfully!");

            } catch (error) {
                console.error(error);
                showToast(error.message, "error");
            }
        }
    );

    // 10. DELETE FEEDBACK

    async function deleteFeedback(id) {

        if (!confirm(
            "Are you sure you want to delete this feedback?"
        )) {
            return;
        }

        try {

            if (USE_DEMO_DATA) {

                feedbackList = feedbackList.filter(
                    item => item.id !== id
                );

                saveDemoData();

            } else {

                await apiRequest(
                    `/feedback/${encodeURIComponent(id)}`,
                    {
                        method: "DELETE"
                    }
                );

            }

            await loadFeedback();

            showToast("Feedback deleted successfully!");

        } catch (error) {
            console.error(error);
            showToast(error.message, "error");
        }
    }

    getElement("feedback-table-body")?.addEventListener(
        "click",
        event => {

            const button = event.target.closest(
                "button[data-action]"
            );

            if (!button) return;

            const id = button.dataset.id;

            if (button.dataset.action === "edit") {
                openEditModal(id);
            }

            if (button.dataset.action === "delete") {
                deleteFeedback(id);
            }
        }
    );

    // 11. ANALYTICS

    function renderAnalytics() {

        const ratingContainer =
            getElement("rating-distribution");

        const subjectContainer =
            getElement("subject-distribution");

        const ratingCounts = [1, 2, 3, 4, 5].map(rating => ({
            rating,
            count: feedbackList.filter(
                item => Number(item.rating) === rating
            ).length
        }));

        const maxRating = Math.max(
            1,
            ...ratingCounts.map(item => item.count)
        );

        if (ratingContainer) {

            ratingContainer.innerHTML =
                ratingCounts.map(item => {

                    const percentage =
                        (item.count / maxRating) * 100;

                    return `
                        <div class="analytics-row">
                            <span>${item.rating} Star</span>

                            <div class="analytics-bar">
                                <div
                                    class="analytics-fill"
                                    style="width:${percentage}%">
                                </div>
                            </div>

                            <span>${item.count}</span>
                        </div>
                    `;
                }).join("");
        }

        const subjectCounts = {};

        feedbackList.forEach(item => {
            subjectCounts[item.subject] =
                (subjectCounts[item.subject] || 0) + 1;
        });

        if (subjectContainer) {

            subjectContainer.innerHTML =
                Object.entries(subjectCounts).length
                    ? Object.entries(subjectCounts)
                        .map(([subject, count]) => `
                            <div class="analytics-row">
                                <span>${escapeHTML(subject)}</span>
                                <strong>${count}</strong>
                            </div>
                        `).join("")
                    : "<p>No subject data available yet.</p>";
        }
    }

    // 12. LOAD DATA

    async function loadFeedback() {

        try {

            if (!USE_DEMO_DATA) {

                const result = await apiRequest("/feedback");

                feedbackList = Array.isArray(result)
                    ? result
                    : result.feedback || result.items || [];

                if (!Array.isArray(feedbackList)) {
                    feedbackList = [];
                }
            }

            renderDashboard();
            renderFeedbackTable();
            renderAnalytics();

        } catch (error) {
            console.error(error);
            showToast("Unable to load feedback.", "error");
        }
    }

    // 13. INITIALIZE

    const statusLabel = document.querySelector(".system-status small");
    if (statusLabel) {
        statusLabel.textContent = USE_DEMO_DATA
            ? "Demo Mode (Local)"
            : "AWS Backend Mode";
    }

    showPage("dashboard");
    loadFeedback();

    console.log(
        "FeedbackHub initialized successfully!"
    );

});
