const byId = (id) => document.getElementById(id);

const totalPartsInput = byId("total-jobs");
const incrementInput = byId("completion-increment");
const breakList = byId("break-list");
const addBreakButton = byId("add-break-button");
const completeButton = byId("complete-button");
const stopButton = byId("stop-button");
const resetButton = byId("reset-button");
const resetPartButton = byId("reset-part-button");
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
let pausedAt = null;
let pausedPeriods = [];
let completedParts = 0;
let completedWorkingMilliseconds = 0;
let personalBestMilliseconds = null;
let timerInterval = null;
let resetConfirmationTimeout = null;

function createTimeInput(className, label, value) {
    const input = document.createElement("input");
    input.type = "time";
    input.className = className;
    input.setAttribute("aria-label", label);
    input.value = value;
    input.addEventListener("input", () => updateDisplay());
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

function getPausedMilliseconds(startTime, endTime, countScheduledBreaks) {
    const periods = [...pausedPeriods];
    if (pausedAt !== null && endTime > pausedAt) {
        periods.push({ start: pausedAt, end: endTime });
    }

    let pausedMilliseconds = 0;
    for (const period of periods) {
        const overlapStart = Math.max(startTime, period.start);
        const overlapEnd = Math.min(endTime, period.end);
        if (overlapEnd > overlapStart) {
            pausedMilliseconds += countScheduledBreaks
                ? getWorkingMilliseconds(overlapStart, overlapEnd)
                : overlapEnd - overlapStart;
        }
    }
    return pausedMilliseconds;
}

function getActiveWorkingMilliseconds(startTime, endTime) {
    return Math.max(
        0,
        getWorkingMilliseconds(startTime, endTime)
            - getPausedMilliseconds(startTime, endTime, true)
    );
}

function getElapsedMilliseconds(startTime, endTime) {
    return Math.max(
        0,
        endTime - startTime - getPausedMilliseconds(startTime, endTime, false)
    );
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

function formatDurationSeconds(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
        return `${hours} hr ${minutes} min ${seconds} sec`;
    }
    if (minutes > 0) {
        return `${minutes} min ${seconds} sec`;
    }
    return `${seconds} sec`;
}

function formatDuration(milliseconds) {
    const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
    return formatDurationSeconds(totalSeconds);
}

function formatTimeRemaining(milliseconds) {
    const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
    return formatDurationSeconds(totalSeconds);
}

function updateIncrementTimer(now = Date.now()) {
    if (lastCompletedAt === null) {
        incrementTimer.textContent = "--:--:--";
        return;
    }

    const timerNow = pausedAt === null ? now : pausedAt;
    const totalSeconds = Math.floor(getElapsedMilliseconds(lastCompletedAt, timerNow) / 1000);
    const timeParts = [
        Math.floor(totalSeconds / 3600),
        Math.floor((totalSeconds % 3600) / 60),
        totalSeconds % 60
    ];
    incrementTimer.textContent = timeParts.map((part) => String(part).padStart(2, "0")).join(":");
}

function restartIncrementTimer(now) {
    if (timerInterval !== null) {
        window.clearInterval(timerInterval);
    }
    updateIncrementTimer(now);
    timerInterval = window.setInterval(updateIncrementTimer, 1000);
}

function stopIncrementTimer(now = Date.now()) {
    if (timerInterval !== null) {
        window.clearInterval(timerInterval);
        timerInterval = null;
    }
    updateIncrementTimer(now);
}

function getTotalParts() {
    return Math.max(1, Math.floor(Number(totalPartsInput.value) || 1));
}

function updateDisplay(now = Date.now()) {
    const remainingParts = Math.max(0, getTotalParts() - completedParts);
    const increment = Number(incrementInput.value);
    const validIncrement = Number.isInteger(increment) && increment > 0;
    updateIncrementTimer(now);

    completedCount.textContent = completedParts;
    remainingCount.textContent = remainingParts;
    personalBest.textContent = personalBestMilliseconds === null
        ? "—"
        : formatDuration(personalBestMilliseconds);

    stopButton.disabled = startedAt === null || pausedAt !== null;
    resetPartButton.disabled = startedAt === null || remainingParts === 0;
    if (remainingParts === 0) {
        completeButton.textContent = "All parts complete";
        completeButton.disabled = true;
    } else if (pausedAt !== null) {
        completeButton.textContent = "Resume tracking";
        completeButton.disabled = false;
    } else if (startedAt === null) {
        completeButton.textContent = "Start tracking";
        completeButton.disabled = false;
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

    const averageMilliseconds = completedWorkingMilliseconds / completedParts;
    const remainingMilliseconds = averageMilliseconds * remainingParts;
    averageTime.textContent = formatDuration(averageMilliseconds);
    timeRemaining.textContent = formatTimeRemaining(remainingMilliseconds);

    if (remainingParts === 0) {
        finishTime.textContent = "All parts complete!";
        return;
    }

    const finish = new Date(addWorkingMilliseconds(now, remainingMilliseconds));
    finishTime.textContent = finish.toLocaleTimeString([], {
        hourCycle: "h12",
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit"
    });
}

function startTracking(now) {
    startedAt = now;
    lastCompletedAt = startedAt;
    pausedAt = null;
    pausedPeriods = [];
    completedWorkingMilliseconds = 0;
    status.textContent = "Tracking started. Set the increment and complete parts as you go.";
    restartIncrementTimer(now);
}

function pauseTracking(now) {
    if (startedAt === null || pausedAt !== null) {
        return;
    }
    pausedAt = now;
    stopIncrementTimer(now);
    status.textContent = "Tracking stopped. Press Start tracking to resume.";
    updateDisplay(now);
}

function resumeTracking(now) {
    pausedPeriods.push({ start: pausedAt, end: now });
    pausedAt = null;
    status.textContent = "Tracking resumed.";
    restartIncrementTimer(now);
}

function completeParts(now) {
    const increment = Number(incrementInput.value);
    const remainingParts = Math.max(0, getTotalParts() - completedParts);
    if (!Number.isInteger(increment) || increment < 1 || increment > remainingParts) {
        return;
    }

    const batchMilliseconds = getActiveWorkingMilliseconds(lastCompletedAt, now);
    completedWorkingMilliseconds += batchMilliseconds;
    if (batchMilliseconds > 0) {
        const perPartMilliseconds = batchMilliseconds / increment;
        if (personalBestMilliseconds === null || perPartMilliseconds < personalBestMilliseconds) {
            personalBestMilliseconds = perPartMilliseconds;
        }
    }

    completedParts += increment;
    lastCompletedAt = now;
    status.textContent = `${increment} ${increment === 1 ? "part" : "parts"} marked complete.`;
    restartIncrementTimer(now);
}

addBreakRow("09:30", "09:45");
addBreakRow("12:00", "12:30");
addBreakRow("14:00", "14:15");

addBreakButton.addEventListener("click", () => {
    addBreakRow();
    updateDisplay();
});

resetButton.addEventListener("click", () => {
    if (resetButton.dataset.confirming !== "true") {
        resetButton.dataset.confirming = "true";
        resetButton.textContent = "Confirm reset job";
        status.textContent = "Press Confirm reset job again to clear this job.";
        resetConfirmationTimeout = window.setTimeout(() => {
            delete resetButton.dataset.confirming;
            resetButton.textContent = "Reset job";
            resetConfirmationTimeout = null;
            status.textContent = "Reset confirmation expired.";
        }, 5000);
        return;
    }

    window.clearTimeout(resetConfirmationTimeout);
    resetConfirmationTimeout = null;
    const now = Date.now();
    startedAt = null;
    lastCompletedAt = null;
    pausedAt = null;
    pausedPeriods = [];
    completedParts = 0;
    completedWorkingMilliseconds = 0;
    personalBestMilliseconds = null;
    delete resetButton.dataset.confirming;
    resetButton.textContent = "Reset job";
    stopIncrementTimer(now);
    status.textContent = "Tracking reset. Press Start tracking when you’re ready.";
    updateDisplay(now);
});

resetPartButton.addEventListener("click", () => {
    if (startedAt === null) {
        return;
    }

    const now = Date.now();
    lastCompletedAt = pausedAt === null ? now : pausedAt;
    if (pausedAt === null) {
        restartIncrementTimer(now);
    }
    status.textContent = "Current part timer reset.";
    updateDisplay(now);
});

stopButton.addEventListener("click", () => {
    pauseTracking(Date.now());
});

completeButton.addEventListener("click", () => {
    const now = Date.now();
    if (startedAt === null) {
        startTracking(now);
    } else if (pausedAt !== null) {
        resumeTracking(now);
    } else {
        completeParts(now);
    }
    updateDisplay(now);
});

totalPartsInput.addEventListener("input", () => updateDisplay());
incrementInput.addEventListener("input", () => updateDisplay());
updateDisplay();
