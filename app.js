const byId = (id) => document.getElementById(id);

const totalPartsInput = byId("total-jobs");
const incrementInput = byId("completion-increment");
const breakList = byId("break-list");
const addBreakButton = byId("add-break-button");
const completeButton = byId("complete-button");
const resetButton = byId("reset-button");
const status = byId("status");
const completedCount = byId("completed-count");
const remainingCount = byId("remaining-count");
const averageTime = byId("average-time");
const personalBest = byId("personal-best");
const timeRemaining = byId("hours-remaining");
const finishTime = byId("finish-time");
const incrementTimer = byId("increment-timer");

let startedAt = null;
let lastCompletedAt = null;
let completedParts = 0;
let personalBestMilliseconds = null;
let timerInterval = null;

function createTimeInput(className, label, value) {
    const input = document.createElement("input");
    input.type = "time";
    input.className = className;
    input.setAttribute("aria-label", label);
    input.value = value;
    input.addEventListener("input", updateDisplay);
    return input;
}

function createCell(content) {
    const cell = document.createElement("td");
    cell.append(content);
    return cell;
}

function addBreakRow(start = "", end = "") {
    const row = document.createElement("tr");
    row.className = "break-row";

    const startInput = createTimeInput("break-start", "Break start time", start);
    const endInput = createTimeInput("break-end", "Break end time", end);
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-break-button";
    removeButton.textContent = "Remove";
    removeButton.setAttribute("aria-label", "Remove break time");
    removeButton.addEventListener("click", () => {
        row.remove();
        updateDisplay();
    });

    row.append(createCell(startInput), createCell(endInput), createCell(removeButton));
    breakList.append(row);
}

function getBreaksForDay(dayStart) {
    const intervals = [];

    for (const row of breakList.querySelectorAll(".break-row")) {
        const startValue = row.querySelector(".break-start").value;
        const endValue = row.querySelector(".break-end").value;
        if (!startValue || !endValue) {
            continue;
        }

        const [startHour, startMinute] = startValue.split(":").map(Number);
        const [endHour, endMinute] = endValue.split(":").map(Number);
        const start = new Date(dayStart);
        const end = new Date(dayStart);
        start.setHours(startHour, startMinute, 0, 0);
        end.setHours(endHour, endMinute, 0, 0);

        if (end > start) {
            intervals.push({ start: start.getTime(), end: end.getTime() });
        }
    }

    intervals.sort((a, b) => a.start - b.start);
    const merged = [];
    for (const interval of intervals) {
        const previous = merged[merged.length - 1];
        if (previous && interval.start <= previous.end) {
            previous.end = Math.max(previous.end, interval.end);
        } else {
            merged.push(interval);
        }
    }
    return merged;
}

function getStartOfDay(timestamp) {
    const day = new Date(timestamp);
    day.setHours(0, 0, 0, 0);
    return day;
}

function getWorkingMilliseconds(startTime, endTime) {
    if (endTime <= startTime) {
        return 0;
    }

    let breakMilliseconds = 0;
    const day = getStartOfDay(startTime);
    while (day.getTime() <= endTime) {
        for (const interval of getBreaksForDay(day.getTime())) {
            const overlapStart = Math.max(startTime, interval.start);
            const overlapEnd = Math.min(endTime, interval.end);
            breakMilliseconds += Math.max(0, overlapEnd - overlapStart);
        }
        day.setDate(day.getDate() + 1);
    }
    return Math.max(0, endTime - startTime - breakMilliseconds);
}

function addWorkingMilliseconds(startTime, workingMilliseconds) {
    let cursor = startTime;
    let remaining = workingMilliseconds;

    while (remaining > 0) {
        const day = getStartOfDay(cursor);
        for (const interval of getBreaksForDay(day.getTime())) {
            if (cursor >= interval.end) {
                continue;
            }
            if (cursor < interval.start) {
                const available = interval.start - cursor;
                if (remaining <= available) {
                    return cursor + remaining;
                }
                remaining -= available;
            }
            cursor = interval.end;
        }

        const nextDay = new Date(day);
        nextDay.setDate(nextDay.getDate() + 1);
        const available = nextDay.getTime() - cursor;
        if (remaining <= available) {
            return cursor + remaining;
        }
        remaining -= available;
        cursor = nextDay.getTime();
    }
    return cursor;
}

function formatDuration(milliseconds) {
    const totalMinutes = Math.floor(milliseconds / 60000);
    const seconds = Math.round((milliseconds % 60000) / 1000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours > 0) {
        return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
    }
    if (totalMinutes > 0) {
        return `${totalMinutes} min`;
    }
    return `${Math.max(1, seconds)} sec`;
}

function formatTimeRemaining(milliseconds) {
    const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${hours} hr ${minutes} min ${seconds} sec`;
}

function updateIncrementTimer() {
    if (lastCompletedAt === null) {
        incrementTimer.textContent = "--:--:--";
        return;
    }

    const totalSeconds = Math.floor(Math.max(0, Date.now() - lastCompletedAt) / 1000);
    const timeParts = [
        Math.floor(totalSeconds / 3600),
        Math.floor((totalSeconds % 3600) / 60),
        totalSeconds % 60
    ];
    incrementTimer.textContent = timeParts.map((part) => String(part).padStart(2, "0")).join(":");
}

function stopIncrementTimer() {
    if (timerInterval !== null) {
        window.clearInterval(timerInterval);
        timerInterval = null;
    }
    updateIncrementTimer();
}

function getTotalParts() {
    return Math.max(1, Math.floor(Number(totalPartsInput.value) || 1));
}

function updateDisplay() {
    const remainingParts = Math.max(0, getTotalParts() - completedParts);
    const increment = Number(incrementInput.value);
    const validIncrement = Number.isInteger(increment) && increment > 0;

    completedCount.textContent = completedParts;
    remainingCount.textContent = remainingParts;
    personalBest.textContent = personalBestMilliseconds === null
        ? "—"
        : formatDuration(personalBestMilliseconds);

    if (startedAt === null) {
        completeButton.textContent = "Start tracking";
        completeButton.disabled = false;
    } else if (remainingParts === 0) {
        completeButton.textContent = "All parts complete";
        completeButton.disabled = true;
    } else {
        completeButton.textContent = validIncrement
            ? `Complete ${increment} ${increment === 1 ? "part" : "parts"}`
            : "Complete parts";
        completeButton.disabled = !validIncrement || increment > remainingParts;
    }

    if (startedAt === null || completedParts === 0) {
        averageTime.textContent = "—";
        timeRemaining.textContent = "—";
        finishTime.textContent = "Complete a part to see an estimate";
        return;
    }

    const averageMilliseconds = getWorkingMilliseconds(startedAt, Date.now()) / completedParts;
    const remainingMilliseconds = averageMilliseconds * remainingParts;
    averageTime.textContent = formatDuration(averageMilliseconds);
    timeRemaining.textContent = formatTimeRemaining(remainingMilliseconds);

    if (remainingParts === 0) {
        finishTime.textContent = "All parts complete!";
        return;
    }

    const finish = new Date(addWorkingMilliseconds(Date.now(), remainingMilliseconds));
    finishTime.textContent = finish.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit"
    });
}

function startTracking() {
    startedAt = Date.now();
    lastCompletedAt = startedAt;
    status.textContent = "Tracking started. Set the increment and complete parts as you go.";
    updateIncrementTimer();
    timerInterval = window.setInterval(updateIncrementTimer, 1000);
}

function completeParts() {
    const increment = Number(incrementInput.value);
    const remainingParts = Math.max(0, getTotalParts() - completedParts);
    if (!Number.isInteger(increment) || increment < 1 || increment > remainingParts) {
        return;
    }

    const now = Date.now();
    const batchMilliseconds = getWorkingMilliseconds(lastCompletedAt, now);
    if (batchMilliseconds > 0) {
        const perPartMilliseconds = batchMilliseconds / increment;
        if (personalBestMilliseconds === null || perPartMilliseconds < personalBestMilliseconds) {
            personalBestMilliseconds = perPartMilliseconds;
        }
    }

    completedParts += increment;
    lastCompletedAt = now;
    status.textContent = `${increment} ${increment === 1 ? "part" : "parts"} marked complete.`;
    updateIncrementTimer();
}

addBreakRow("09:30", "09:45");
addBreakRow("12:00", "12:30");
addBreakRow("14:00", "14:15");

addBreakButton.addEventListener("click", () => {
    addBreakRow();
    updateDisplay();
});

resetButton.addEventListener("click", () => {
    startedAt = null;
    lastCompletedAt = null;
    completedParts = 0;
    personalBestMilliseconds = null;
    stopIncrementTimer();
    status.textContent = "Tracking reset. Press Start tracking when you’re ready.";
    updateDisplay();
});

completeButton.addEventListener("click", () => {
    if (startedAt === null) {
        startTracking();
    } else {
        completeParts();
    }
    updateDisplay();
});

totalPartsInput.addEventListener("input", updateDisplay);
incrementInput.addEventListener("input", updateDisplay);
updateDisplay();
updateIncrementTimer();
