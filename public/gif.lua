local args = { ... }

local path, name, fpsOverride
local first, second = args[1], args[2]
if first then
    if tonumber(first) then
        fpsOverride = tonumber(first)
    elseif fs.exists(first) then
        path = first
    else
        name = first
    end
end
if not fpsOverride and second then fpsOverride = tonumber(second) end

local monitor = name and peripheral.wrap(name) or peripheral.find("monitor")
if not monitor then
    error("No monitor attached")
end
if not monitor.isColor() then
    error("An advanced (colour) monitor is required")
end

monitor.setTextScale(0.5)
local monitorW, monitorH = monitor.getSize()

local function readHeader(entry)
    local handle = fs.open(entry, "rb")
    if not handle then return nil end
    local line = handle.readLine()
    handle.close()
    local magic, w, h, fps, count = (line or ""):match("^(%S+)%s+(%d+)%s+(%d+)%s+(%d+)%s+(%d+)$")
    if magic ~= "CCG6" then return nil end
    return { path = entry, w = tonumber(w), h = tonumber(h), fps = tonumber(fps), count = tonumber(count) }
end

local function findAnimation(w, h)
    local found, others = nil, {}
    for _, entry in ipairs(fs.list("")) do
        if not fs.isDir(entry) then
            local info = readHeader(entry)
            if info then
                if info.w == w and info.h == h then
                    if not found or entry < found.path then found = info end
                else
                    others[#others + 1] = ("%s (%dx%d)"):format(entry, info.w, info.h)
                end
            end
        end
    end
    return found, others
end

if not path then
    local found, others = findAnimation(monitorW, monitorH)
    if not found then
        error(("No animation for a %dx%d screen. Available: %s"):format(
            monitorW, monitorH, #others > 0 and table.concat(others, ", ") or "(none)"))
    end
    path = found.path
end

local file = assert(fs.open(path, "rb"), "Cannot open " .. tostring(path))
local magic, w, h, fps, count = (file.readLine() or ""):match("^(%S+)%s+(%d+)%s+(%d+)%s+(%d+)%s+(%d+)$")
if magic ~= "CCG6" then
    error(path .. " is not a CCG6 animation file")
end
w, h, fps, count = tonumber(w), tonumber(h), tonumber(fps), tonumber(count)
if fpsOverride then fps = fpsOverride end

if w ~= monitorW or h ~= monitorH then
    error(("%s is %dx%d cells, this monitor is %dx%d. Set the text scale to 0.5 on a matching wall, or regenerate the file."):format(
        path, w, h, monitorW, monitorH))
end

local rawPalette = file.read(48)
if not rawPalette or #rawPalette < 48 then
    error("Truncated palette")
end
for i = 1, 16 do
    local r, g, b = rawPalette:byte(i * 3 - 2, i * 3)
    monitor.setPaletteColour(2 ^ (i - 1), r / 255, g / 255, b / 255)
end

local start = file.seek("cur")

local HEX = "0123456789abcdef"
local fgChar, bgChar = {}, {}
for i = 0, 255 do
    local hi, lo = math.floor(i / 16) + 1, i % 16 + 1
    fgChar[i] = HEX:sub(hi, hi)
    bgChar[i] = HEX:sub(lo, lo)
end

print(("Playing %s: %dx%d cells (%dx%d sub-pixels), %d frames at %d fps"):format(
    path, w, h, w * 2, h * 3, count, fps))
print("Ctrl+T to stop")

local fgRow, bgRow = {}, {}
local frameTime = 1 / fps
local function now() return os.epoch("utc") / 1000 end
local nextFrame = now()

while true do
    for _ = 1, count do
        for row = 1, h do
            local text = file.read(w)
            local packed = file.read(w)
            if not text or not packed then
                error("Truncated frame data")
            end
            for i = 1, w do
                local b = packed:byte(i)
                fgRow[i] = fgChar[b]
                bgRow[i] = bgChar[b]
            end
            monitor.setCursorPos(1, row)
            monitor.blit(text, table.concat(fgRow), table.concat(bgRow))
        end

        nextFrame = nextFrame + frameTime
        local wait = nextFrame - now()
        if wait > 0 then
            sleep(wait)
        elseif wait < -frameTime then
            nextFrame = now()
        end
    end

    file.seek("set", start)
end
