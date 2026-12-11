local api_base_url = "https://ipod-2to6magyna-uc.a.run.app/"
local version = "2.1"
local CHUNK = 8 * 1024
local SAMPLE_RATE = 48000
local VOLUME_STEP = 0.25

local width, height = term.getSize()

local tab = 1
local mode = "browse"

local results = nil
local resultSel = 1
local resultScroll = 1
local searchText = nil
local searchUrl = nil
local searchError = false
local searching = false
local inputText = ""

local queue = {}
local queueSel = 1
local queueScroll = 1
local history = {}
local session = {}
local now = nil
local playing = false
local paused = false
local looping = tonumber(settings.get("music.loop")) or 0
local volume = tonumber(settings.get("music.volume"))
if volume == nil then volume = 1.5 end
volume = math.max(0, math.min(3, volume))

local is_loading = false
local loading_since = 0
local is_error = false

local audioUrl = nil
local player = { handle = nil, samples = 0, duration = nil, lastBuffer = nil, replay = nil }
local okDfpwm, dfpwm = pcall(require, "cc.audio.dfpwm")
if not okDfpwm then
	error("cc.audio.dfpwm is missing.", 0)
end
local decoder = nil
local pending = nil
local retryTimer = nil
local requestSeq = 0
local menu = nil
local hits = {}

local speakers = { peripheral.find("speaker") }
if #speakers == 0 then
	error("No speakers attached. Connect a speaker to this computer (or use an Advanced Noisy Pocket Computer, and restart Minecraft if it is not detected).", 0)
end

math.randomseed(os.epoch("utc") % 2147483647)

local function min(a, b) if a < b then return a end return b end
local function max(a, b) if a > b then return a end return b end

local function truncate(s, w)
	s = tostring(s)
	if w <= 0 then return "" end
	if #s > w then return s:sub(1, w) end
	return s
end

local function center(s, w)
	s = tostring(s)
	if #s >= w then return s:sub(1, w) end
	local left = math.floor((w - #s) / 2)
	return string.rep(" ", left) .. s .. string.rep(" ", w - #s - left)
end

local marqueeKey, marqueeOffset, marqueeDir, marqueeHold, marqueeWidth = nil, 0, 1, 0, 0

local function marqueeText(s, w)
	s = tostring(s)
	if w <= 0 then return "" end
	if #s <= w then
		marqueeKey, marqueeOffset, marqueeDir, marqueeHold = nil, 0, 1, 0
		return s
	end
	if s ~= marqueeKey or w ~= marqueeWidth then
		marqueeKey, marqueeOffset, marqueeDir, marqueeHold, marqueeWidth = s, 0, 1, 6, w
	end
	if marqueeOffset > #s - w then marqueeOffset = #s - w end
	return s:sub(marqueeOffset + 1, marqueeOffset + w)
end

local function marqueeStep()
	if marqueeKey == nil then return false end
	local maxOffset = #marqueeKey - marqueeWidth
	if maxOffset <= 0 then return false end
	if marqueeHold > 0 then
		marqueeHold = marqueeHold - 1
		return false
	end
	marqueeOffset = marqueeOffset + marqueeDir
	if marqueeOffset >= maxOffset then
		marqueeOffset, marqueeDir, marqueeHold = maxOffset, -1, 6
	elseif marqueeOffset <= 0 then
		marqueeOffset, marqueeDir, marqueeHold = 0, 1, 6
	end
	return true
end

local function fmtTime(seconds)
	seconds = math.floor(seconds or 0)
	if seconds < 0 then seconds = 0 end
	local h = math.floor(seconds / 3600)
	local m = math.floor((seconds % 3600) / 60)
	local s = seconds % 60
	if h > 0 then return ("%d:%02d:%02d"):format(h, m, s) end
	return ("%d:%02d"):format(m, s)
end

local function durationOf(t)
	local artist = t.artist or ""
	local h, m, s = artist:match("^(%d+):(%d%d):(%d%d)")
	if h then return tonumber(h) * 3600 + tonumber(m) * 60 + tonumber(s) end
	m, s = artist:match("^(%d+):(%d%d)")
	if m then return tonumber(m) * 60 + tonumber(s) end
	return nil
end

local function spinner()
	local frames = { "|", "/", "-", "\\" }
	return frames[(math.floor(os.clock() * 4) % 4) + 1]
end

local function put(x, y, s, fg, bg)
	if y < 1 or y > height then return end
	term.setCursorPos(max(1, min(width, x)), y)
	term.setBackgroundColor(bg or colors.black)
	term.setTextColor(fg or colors.white)
	term.write(tostring(s))
end

local function fill(x1, y1, x2, y2, color)
	if y2 < 1 or y1 > height then return end
	y1 = max(1, y1)
	y2 = min(height, y2)
	x1 = max(1, x1)
	x2 = min(width, x2)
	if x2 < x1 then return end
	term.setBackgroundColor(color)
	for y = y1, y2 do
		term.setCursorPos(x1, y)
		term.write(string.rep(" ", x2 - x1 + 1))
	end
end

local function addHit(x1, y1, x2, y2, fn, right)
	hits[#hits + 1] = { x1 = x1, y1 = y1, x2 = x2, y2 = y2, fn = fn, right = right }
end

local function putLine(x, y, s, fg)
	s = tostring(s)
	local w = width - x + 1
	if #s < w then s = s .. string.rep(" ", w - #s) end
	put(x, y, s, fg, colors.black)
end

local function hitAt(x, y, from, button)
	for i = #hits, (from or 1), -1 do
		local h = hits[i]
		if x >= h.x1 and x <= h.x2 and y >= h.y1 and y <= h.y2 then
			if button == 2 then return h.right end
			return h.fn
		end
	end
	return nil
end

local function bump()
	os.queueEvent("audio_update")
	os.queueEvent("redraw_screen")
end

local function closePlayer()
	if player.handle then
		pcall(player.handle.close, player.handle)
		player.handle = nil
	end
end

local function speakersStop()
	for _, sp in ipairs(speakers) do
		pcall(sp.stop)
	end
end

local function play(t, noHistory)
	if t == nil then return end
	closePlayer()
	speakersStop()
	if now and now ~= t and not noHistory then
		history[#history + 1] = now
		if #history > 50 then table.remove(history, 1) end
	end
	now = t
	session[#session + 1] = t
	if #session > 500 then table.remove(session, 1) end
	playing = true
	paused = false
	is_error = false
	is_loading = true
	loading_since = os.clock()
	player.samples = 0
	player.duration = durationOf(t)
	player.lastBuffer = nil
	player.replay = nil
	pending = nil
	decoder = dfpwm.make_decoder()
	requestSeq = requestSeq + 1
	audioUrl = api_base_url .. "?v=" .. version .. "&id=" .. textutils.urlEncode(t.id) .. "&r=" .. requestSeq
	if not http.request({ url = audioUrl, binary = true }) then
		is_loading = false
		is_error = true
		playing = false
	end
	bump()
end

local function stopPlayback(clearNow)
	closePlayer()
	speakersStop()
	playing = false
	paused = false
	is_loading = false
	is_error = false
	player.samples = 0
	player.lastBuffer = nil
	player.replay = nil
	pending = nil
	session = {}
	if clearNow then
		now = nil
		player.duration = nil
	end
	bump()
end

local function pauseToggle()
	if not playing then return end
	if not paused then
		paused = true
		speakersStop()
		bump()
	else
		paused = false
		if pending then
			pending.done = {}
		else
			player.replay = player.lastBuffer
		end
		bump()
	end
end

local function nextTrack()
	if #queue == 0 then
		stopPlayback()
		return
	end
	play(table.remove(queue, 1))
end

local function prevTrack()
	local t = table.remove(history)
	if t then
		play(t, true)
	elseif now then
		play(now, true)
	end
end

local function advanceAtEnd()
	if looping == 2 then
		play(now, true)
	elseif #queue > 0 then
		play(table.remove(queue, 1))
	elseif looping == 1 and #session > 0 then
		queue = session
		session = {}
		play(table.remove(queue, 1), true)
	else
		playing = false
		paused = false
		is_loading = false
		player.samples = 0
		bump()
	end
end

local function shuffleQueue()
	for i = #queue, 2, -1 do
		local j = math.random(i)
		queue[i], queue[j] = queue[j], queue[i]
	end
	bump()
end

local function setVolume(v)
	volume = math.max(0, math.min(3, v))
	settings.set("music.volume", volume)
	os.queueEvent("redraw_screen")
end

local function cycleLoop()
	looping = (looping + 1) % 3
	settings.set("music.loop", looping)
	os.queueEvent("redraw_screen")
end

local function itemsOf(t)
	if t.type == "playlist" and type(t.playlist_items) == "table" then
		return t.playlist_items
	end
	return { t }
end

local function enqueue(tracks, where)
	if type(tracks) ~= "table" then return end
	tracks = { table.unpack(tracks) }
	if where == "front" then
		for i = #tracks, 1, -1 do
			table.insert(queue, 1, tracks[i])
		end
	else
		for i = 1, #tracks do
			queue[#queue + 1] = tracks[i]
		end
	end
	bump()
end

local function startSearch(q)
	searchText = q
	searchError = false
	searching = true
	results = nil
	resultSel, resultScroll = 1, 1
	searchUrl = api_base_url .. "?v=" .. version .. "&search=" .. textutils.urlEncode(q)
	if not http.request(searchUrl) then
		searching = false
		searchError = true
	end
	os.queueEvent("redraw_screen")
end

local function parseResults(body)
	local ok, data = pcall(textutils.unserializeJSON, body)
	if not ok or type(data) ~= "table" then return nil end
	local out = {}
	for _, item in ipairs(data) do
		if type(item) == "table" and type(item.id) == "string" then
			local name = tostring(item.name or "")
			local lower = name:lower()
			if name:byte(1) ~= 16 and not lower:find("patreon", 1, true) and not lower:find("keep this free", 1, true) then
				item.name = name
				item.artist = tostring(item.artist or "")
				out[#out + 1] = item
			end
		end
	end
	return out
end

local function tabNames()
	if width >= 44 then
		return { "Now Playing", "Search", "Queue" }
	end
	return { "Playing", "Search", "Queue" }
end

local function drawTabs()
	local names = tabNames()
	local w = math.floor(width / #names)
	for i, name in ipairs(names) do
		local x = (i - 1) * w + 1
		local last = (i == #names)
		local right = last and width or (x + w - 1)
		local active = (i == tab)
		fill(x, 1, right, 1, active and colors.white or colors.gray)
		put(x, 1, center(name, right - x + 1), active and colors.black or colors.white, active and colors.white or colors.gray)
		addHit(x, 1, right, 1, function()
			tab = i
			mode = "browse"
			bump()
		end)
	end
end

local function statusText()
	if is_error then return "Network error", colors.red end
	if is_loading then
		return ("Loading %s %ds"):format(spinner(), math.floor(os.clock() - loading_since)), colors.lightGray
	end
	if paused then return "Paused", colors.yellow end
	local elapsed = player.samples / SAMPLE_RATE
	if playing then
		if player.duration then
			return ("Playing %s/%s"):format(fmtTime(elapsed), fmtTime(player.duration)), colors.white
		end
		return ("Playing %s"):format(fmtTime(elapsed)), colors.white
	end
	if now then
		if player.duration then
			return ("Stopped %s/%s"):format(fmtTime(elapsed), fmtTime(player.duration)), colors.lightGray
		end
		return ("Stopped %s"):format(fmtTime(elapsed)), colors.lightGray
	end
	return "Nothing playing", colors.lightGray
end

local function drawProgress()
	if mode == "input" or menu or tab ~= 1 then return end
	if not now then
		fill(1, 5, width, 6, colors.black)
		return
	end
	local text, color = statusText()
	putLine(2, 5, text, color)
	local barX1, barX2 = 2, width - 1
	local barW = barX2 - barX1 + 1
	if barW > 0 then
		fill(barX1, 6, barX2, 6, colors.gray)
		local frac = 0
		if player.duration and player.duration > 0 then
			frac = math.min(1, (player.samples / SAMPLE_RATE) / player.duration)
		end
		local filled = math.floor(frac * barW + 0.5)
		if filled > 0 then fill(barX1, 6, barX1 + filled - 1, 6, colors.white) end
	end
end

local queueRemove, queueMove, openQueueMenu

local function transportButton(x, label, action)
	fill(x, 8, x + 4, 8, colors.gray)
	put(x, 8, label, colors.white, colors.gray)
	addHit(x, 8, x + 4, 8, action)
end

local function drawNowPlaying()
	if now then
		putLine(2, 3, marqueeText(now.name, width - 2), colors.white)
		putLine(2, 4, truncate(now.artist, width - 2), colors.lightGray)
	else
		putLine(2, 3, "Nothing playing", colors.lightGray)
		putLine(2, 4, "", colors.gray)
	end
	drawProgress()

	transportButton(2, paused and "Play" or (playing and "Pause" or "Play"), function()
		if playing then
			pauseToggle()
		elseif now then
			play(now, true)
		elseif #queue > 0 then
			play(table.remove(queue, 1))
		end
	end)
	transportButton(8, "Stop", function() stopPlayback() end)
	transportButton(14, "Prev", prevTrack)
	transportButton(20, "Next", nextTrack)
	if width >= 46 then
		transportButton(26, "Shuffle", shuffleQueue)
	end

	local loopLabel = ({ [0] = "Loop:Off", "Loop:All", "Loop:One" })[looping]
	local loopX = 2
	fill(loopX, 9, loopX + 7, 9, looping ~= 0 and colors.white or colors.gray)
	put(loopX, 9, loopLabel, looping ~= 0 and colors.black or colors.white, looping ~= 0 and colors.white or colors.gray)
	addHit(loopX, 9, loopX + 7, 9, cycleLoop)
	putLine(12, 9, ("Queue: %d"):format(#queue), colors.lightGray)
	addHit(12, 9, width, 9, function()
		tab = 3
		bump()
	end)

	local vx1 = 4
	local vx2 = width - 6
	if vx2 >= vx1 then
		put(2, 11, "-", colors.white, colors.gray)
		put(width, 11, "+", colors.white, colors.gray)
		fill(vx1, 11, vx2, 11, colors.gray)
		local filled = math.floor((volume / 3) * (vx2 - vx1 + 1) + 0.5)
		if filled > 0 then fill(vx1, 11, vx1 + filled - 1, 11, colors.lime) end
	end
	put(width - 4, 11, ("%3d%%"):format(math.floor(volume / 3 * 100 + 0.5)), colors.white, colors.black)

	local headerY = 13
	if headerY <= height - 1 then
		fill(1, headerY, width, height - 1, colors.black)
		put(2, headerY, "Up next", colors.gray, colors.black)
		addHit(2, headerY, 9, headerY, function()
			tab = 3
			bump()
		end)
		if #queue > 0 then
			put(width - 5, headerY, ("%d"):format(#queue), colors.gray, colors.black)
		end
	end
	local rows = height - 1 - headerY
	if rows > 0 then
		for i = 1, min(rows, #queue) do
			local y = headerY + i
			local t = queue[i]
			putLine(2, y, truncate(("%d. %s"):format(i, t.name), width - 2), colors.white)
			addHit(1, y, width, y, function()
				local picked = table.remove(queue, i)
				play(picked)
			end, function() openQueueMenu(i) end)
		end
	end
end

local function openMenu(t)
	local options
	if t.type == "playlist" then
		options = {
			{ "Play now", function()
				local items = itemsOf(t)
				if #items == 0 then return end
				now = nil
				queue = {}
				for i = 2, #items do queue[#queue + 1] = items[i] end
				play(items[1], true)
			end },
			{ "Shuffle play", function()
				local items = itemsOf(t)
				if #items == 0 then return end
				for i = #items, 2, -1 do
					local j = math.random(i)
					items[i], items[j] = items[j], items[i]
				end
				now = nil
				queue = {}
				for i = 2, #items do queue[#queue + 1] = items[i] end
				play(items[1], true)
			end },
			{ "Play next", function() enqueue(itemsOf(t), "front") end },
			{ "Add to queue", function() enqueue(itemsOf(t), "back") end },
			{ "Cancel", function() end },
		}
	else
		options = {
			{ "Play now", function() play(t) end },
			{ "Play next", function() enqueue({ t }, "front") end },
			{ "Add to queue", function() enqueue({ t }, "back") end },
			{ "Cancel", function() end },
		}
	end
	menu = { title = t.name, options = options, sel = 1, hitStart = #hits + 1 }
	os.queueEvent("redraw_screen")
end

function openQueueMenu(i)
	local t = queue[i]
	if not t then return end
	menu = {
		title = ("%d. %s"):format(i, t.name),
		sel = 1,
		hitStart = #hits + 1,
		options = {
			{ "Play now", function()
				local picked = table.remove(queue, i)
				if picked then play(picked) end
			end },
			{ "Move up", function() queueMove(i, -1) end },
			{ "Move down", function() queueMove(i, 1) end },
			{ "Remove", function() queueRemove(i) end },
			{ "Cancel", function() end },
		},
	}
	os.queueEvent("redraw_screen")
end

local function menuClose()
	menu = nil
	os.queueEvent("redraw_screen")
end

local function drawMenu()
	if not menu then return end
	local boxW = min(width - 2, 30)
	local boxH = #menu.options + 3
	local x1 = math.floor((width - boxW) / 2) + 1
	local y1 = math.floor((height - boxH) / 2) + 1
	local x2, y2 = x1 + boxW - 1, y1 + boxH - 1
	menu.hitStart = #hits + 1
	fill(x1, y1, x2, y2, colors.gray)
	fill(x1 + 1, y1 + 1, x2 - 1, y2 - 1, colors.lightGray)
	menu.titleX, menu.titleY, menu.titleW = x1 + 2, y1 + 1, boxW - 4
	put(menu.titleX, menu.titleY, marqueeText(menu.title, menu.titleW), colors.black, colors.lightGray)
	for i, opt in ipairs(menu.options) do
		local y = y1 + 1 + i
		local selected = (i == menu.sel)
		fill(x1 + 1, y, x2 - 1, y, selected and colors.white or colors.lightGray)
		put(x1 + 2, y, opt[1], colors.black, selected and colors.white or colors.lightGray)
		addHit(x1 + 1, y, x2 - 1, y, function()
			menuClose()
			opt[2]()
		end, function()
			menuClose()
			opt[2]()
		end)
	end
end

local searchTop, queueTop = 7, 5

local function resultLabel(t)
	if t.type == "playlist" then
		return "PL  " .. t.name
	end
	local d = durationOf(t)
	return (d and fmtTime(d) or " -- ") .. "  " .. t.name
end

local function queueLabel(i, t)
	return ("%d. %s"):format(i, t.name)
end

local function drawSearch()
	local boxColor = (mode == "input") and colors.white or colors.lightGray
	fill(2, 3, width - 1, 5, boxColor)
	local shown = searchText or ""
	if mode == "input" then shown = inputText end
	if #shown > width - 4 then shown = shown:sub(-(width - 4)) end
	put(3, 4, truncate(shown, width - 4), colors.black, boxColor)
	if mode ~= "input" and #shown == 0 then
		put(3, 4, truncate("Search or paste a YouTube link", width - 4), colors.gray, boxColor)
	end
	addHit(2, 3, width - 1, 5, function()
		mode = "input"
		inputText = searchText or ""
		os.queueEvent("redraw_screen")
	end)

	local top = searchTop
	local available = height - 1 - top + 1
	fill(1, top, width, height - 1, colors.black)
	if searchError then
		put(2, top, "Network error", colors.red, colors.black)
	elseif results == nil then
		if searching then
			put(2, top, "Searching " .. spinner(), colors.lightGray, colors.black)
		else
			put(2, top, "Press / or click the box", colors.gray, colors.black)
		end
	elseif #results == 0 then
		put(2, top, "No results", colors.gray, colors.black)
	else
		if resultSel < resultScroll then resultScroll = resultSel end
		if resultSel > resultScroll + available - 1 then resultScroll = resultSel - available + 1 end
		if resultScroll < 1 then resultScroll = 1 end
		for row = 0, available - 1 do
			local i = resultScroll + row
			local t = results[i]
			if not t then break end
			local y = top + row
			local selected = (i == resultSel)
			local label = resultLabel(t)
			local text = truncate(label, width - 2)
			if selected then text = marqueeText(label, width - 2) end
			fill(1, y, width, y, selected and colors.lightGray or colors.black)
			put(2, y, text, selected and colors.black or colors.white, selected and colors.lightGray or colors.black)
			addHit(1, y, width, y, function()
				resultSel = i
				openMenu(t)
			end, function()
				resultSel = i
				openMenu(t)
			end)
		end
	end
end

local function drawQueue()
	if queueSel > #queue then queueSel = max(1, #queue) end
	fill(1, 3, width, 3, colors.black)
	put(2, 3, ("Queue: %d"):format(#queue), colors.white, colors.black)
	if width >= 34 then
		fill(width - 16, 3, width - 10, 3, colors.gray)
		put(width - 16, 3, "Shuffle", colors.white, colors.gray)
		addHit(width - 16, 3, width - 10, 3, shuffleQueue)
		fill(width - 8, 3, width - 4, 3, colors.gray)
		put(width - 8, 3, "Clear", colors.white, colors.gray)
		addHit(width - 8, 3, width - 4, 3, function()
			queue = {}
			queueSel = 1
			bump()
		end)
	end
	local top = queueTop
	local available = height - 1 - top + 1
	fill(1, top, width, height - 1, colors.black)
	if #queue == 0 then
		put(2, top, "Queue is empty", colors.gray, colors.black)
		return
	end
	if queueSel < queueScroll then queueScroll = queueSel end
	if queueSel > queueScroll + available - 1 then queueScroll = queueSel - available + 1 end
	if queueScroll < 1 then queueScroll = 1 end
	for row = 0, available - 1 do
		local i = queueScroll + row
		local t = queue[i]
		if not t then break end
		local y = top + row
		local selected = (i == queueSel)
		local label = queueLabel(i, t)
		local text = truncate(label, width - 2)
		if selected then text = marqueeText(label, width - 2) end
		fill(1, y, width, y, selected and colors.lightGray or colors.black)
		put(2, y, text, selected and colors.black or colors.white, selected and colors.lightGray or colors.black)
		addHit(1, y, width, y, function()
			if queueSel == i then
				local picked = table.remove(queue, i)
				play(picked)
			else
				queueSel = i
				os.queueEvent("redraw_screen")
			end
		end, function() openQueueMenu(i) end)
	end
end

local function drawHints()
	local text
	if mode == "input" then
		text = "Enter: search   Right-click: clear"
	elseif tab == 1 then
		text = "Space play  N/B next/prev  S shuffle  +/- vol"
	elseif tab == 2 then
		text = "Up/Down select  Enter menu  R-click clear  / search"
	else
		text = "Enter play  D del  U/J move  S shuf  C clear"
	end
	if width < 40 then
		if mode == "input" then
			text = "Enter: go  R-click: clear"
		elseif tab == 3 then
			text = "Ent play D del U/J S/C"
		elseif tab == 1 then
			text = "Spc play N/B skip S shuf"
		elseif tab == 2 then
			text = "Enter:menu  /:search"
		end
	end
	text = truncate(text, width)
	if #text < width then text = text .. string.rep(" ", width - #text) end
	put(1, height, text, colors.gray, colors.black)
end

local function drawFocusRow()
	if menu then
		if menu.titleX then
			put(menu.titleX, menu.titleY, marqueeText(menu.title, menu.titleW), colors.black, colors.lightGray)
		end
		return
	end
	if mode == "input" then return end
	if tab == 1 then
		if now then putLine(2, 3, marqueeText(now.name, width - 2), colors.white) end
	elseif tab == 2 then
		local t = results and results[resultSel]
		if t then
			local y = searchTop + resultSel - resultScroll
			if y >= searchTop and y <= height - 1 then
				put(2, y, marqueeText(resultLabel(t), width - 2), colors.black, colors.lightGray)
			end
		end
	elseif tab == 3 then
		local t = queue[queueSel]
		if t then
			local y = queueTop + queueSel - queueScroll
			if y >= queueTop and y <= height - 1 then
				put(2, y, marqueeText(queueLabel(queueSel, t), width - 2), colors.black, colors.lightGray)
			end
		end
	end
end

local function redraw()
	hits = {}
	term.setCursorBlink(false)
	term.setBackgroundColor(colors.black)
	term.clear()
	drawTabs()
	if tab == 1 then
		drawNowPlaying()
	elseif tab == 2 then
		drawSearch()
	else
		drawQueue()
	end
	drawHints()
	drawMenu()
	if mode == "input" then
		term.setCursorBlink(true)
		local shown = inputText
		local maxLen = width - 4
		if #shown > maxLen then shown = shown:sub(-maxLen) end
		term.setCursorPos(min(width, 3 + #shown), 4)
	end
end

function queueRemove(i)
	if i < 1 or i > #queue then return end
	table.remove(queue, i)
	if queueSel > #queue then queueSel = max(1, #queue) end
	bump()
end

function queueMove(i, delta)
	local j = i + delta
	if j < 1 or j > #queue then return end
	queue[i], queue[j] = queue[j], queue[i]
	queueSel = j
	bump()
end

local function submitInput()
	local q = inputText
	mode = "browse"
	if #q == 0 then
		searchText = nil
		searchUrl = nil
		results = nil
		searchError = false
		os.queueEvent("redraw_screen")
	else
		startSearch(q)
	end
end

local function handleKey(k)
	if menu then
		if k == keys.up then
			menu.sel = math.max(1, menu.sel - 1)
			os.queueEvent("redraw_screen")
		elseif k == keys.down then
			menu.sel = math.min(#menu.options, menu.sel + 1)
			os.queueEvent("redraw_screen")
		elseif k == keys.enter or k == keys.numPadEnter then
			local opt = menu.options[menu.sel]
			menuClose()
			opt[2]()
		elseif k == keys.escape then
			menuClose()
		end
		return
	end
	if k == keys.one then tab = 1; os.queueEvent("redraw_screen")
	elseif k == keys.two then tab = 2; os.queueEvent("redraw_screen")
	elseif k == keys.three then tab = 3; os.queueEvent("redraw_screen")
	elseif k == keys.tab then tab = (tab % 3) + 1; os.queueEvent("redraw_screen")
	elseif k == keys.space then
		if playing then
			pauseToggle()
		elseif now then
			play(now, true)
		elseif #queue > 0 then
			play(table.remove(queue, 1))
		end
	elseif k == keys.s then shuffleQueue()
	elseif k == keys.x then stopPlayback()
	elseif k == keys.n then nextTrack()
	elseif k == keys.b then prevTrack()
	elseif k == keys.l then cycleLoop()
	elseif k == keys.equals or k == keys.numPadAdd then setVolume(volume + VOLUME_STEP)
	elseif k == keys.minus or k == keys.numPadSubtract then setVolume(volume - VOLUME_STEP)
	elseif k == keys.up then
		if tab == 2 and results then
			resultSel = math.max(1, resultSel - 1)
		elseif tab == 3 then
			queueSel = math.max(1, queueSel - 1)
		end
		os.queueEvent("redraw_screen")
	elseif k == keys.down then
		if tab == 2 and results then
			resultSel = math.min(#results, resultSel + 1)
		elseif tab == 3 then
			queueSel = math.min(math.max(1, #queue), queueSel + 1)
		end
		os.queueEvent("redraw_screen")
	elseif k == keys.enter or k == keys.numPadEnter then
		if tab == 2 and results then
			local t = results[resultSel]
			if t then openMenu(t) end
		elseif tab == 3 then
			local t = queue[queueSel]
			if t then
				table.remove(queue, queueSel)
				play(t)
			end
		end
	elseif k == keys.delete or k == keys.backspace then
		if tab == 3 then queueRemove(queueSel) end
	elseif k == keys.d then
		if tab == 3 then queueRemove(queueSel) end
	elseif k == keys.u then
		if tab == 3 then queueMove(queueSel, -1) end
	elseif k == keys.j then
		if tab == 3 then queueMove(queueSel, 1) end
	elseif k == keys.c then
		if tab == 3 then queue = {}; queueSel = 1; bump() end
	elseif k == keys.escape then
		if tab == 2 then
			results = nil
			searchError = false
			os.queueEvent("redraw_screen")
		end
	end
end

local function clickAt(x, y, button)
	if menu then
		local fn = hitAt(x, y, menu.hitStart, button)
		if fn then
			fn()
			return
		end
		if button == 2 then
			menu = nil
			redraw()
			return
		end
		menu = nil
		redraw()
	end
	if button == 2 then
		if tab == 2 and y >= 3 and y <= 5 and x >= 2 and x <= width - 1 then
			searchText = nil
			searchUrl = nil
			results = nil
			searchError = false
			searching = false
			inputText = ""
			mode = "browse"
			bump()
			return
		end
		local fn = hitAt(x, y, nil, 2)
		if fn then fn() end
		return
	end
	if mode == "input" then
		if x >= 2 and x <= width - 1 and y >= 3 and y <= 5 then return end
		mode = "browse"
		term.setCursorBlink(false)
		redraw()
	end
	if tab == 1 and y == 11 then
		local vx1, vx2 = 4, width - 6
		if x == 2 then
			setVolume(volume - VOLUME_STEP)
			return
		elseif x == width then
			setVolume(volume + VOLUME_STEP)
			return
		elseif vx2 >= vx1 and x >= vx1 and x <= vx2 then
			setVolume((x - vx1 + 0.5) / (vx2 - vx1 + 1) * 3)
			return
		end
	end
	local fn = hitAt(x, y)
	if fn then fn() end
end

local function armRetry()
	if not retryTimer then retryTimer = os.startTimer(0.25) end
end

local function stepAudio()
	if not playing or paused then return end

	if not pending then
		if not player.handle then return end
		local buf, count
		if player.replay then
			buf, count = player.replay, false
			player.replay = nil
		else
			local chunk = player.handle.read(CHUNK)
			if not chunk then
				closePlayer()
				advanceAtEnd()
				return
			end
			buf, count = decoder(chunk), true
			player.lastBuffer = buf
		end
		pending = { buf = buf, count = count, done = {} }
	end

	local ready = true
	for i = 1, #speakers do
		if not pending.done[i] then
			local ok, accepted = pcall(speakers[i].playAudio, pending.buf, volume)
			if ok and accepted then
				pending.done[i] = true
			elseif ok then
				ready = false
			else
				pending.done[i] = true
			end
		end
	end

	if not ready then
		armRetry()
		return
	end

	if pending.count then player.samples = player.samples + #pending.buf end
	pending = nil
end

local function isOurSpeaker(name)
	for _, sp in ipairs(speakers) do
		if peripheral.getName(sp) == name then return true end
	end
	return false
end

local function handleHttpSuccess(url, handle)
	if url == searchUrl then
		local body = handle.readAll()
		handle.close()
		searching = false
		results = parseResults(body)
		searchError = (results == nil)
		resultSel, resultScroll = 1, 1
		os.queueEvent("redraw_screen")
	elseif url == audioUrl then
		closePlayer()
		player.handle = handle
		player.samples = 0
		player.lastBuffer = nil
		player.replay = nil
		pending = nil
		is_loading = false
		os.queueEvent("redraw_screen")
		stepAudio()
	else
		pcall(handle.close, handle)
	end
end

local function handleHttpFailure(url, handle)
	if handle then pcall(handle.close, handle) end
	if url == searchUrl then
		searching = false
		searchError = true
		os.queueEvent("redraw_screen")
	elseif url == audioUrl then
		is_loading = false
		is_error = true
		playing = false
		closePlayer()
		pending = nil
		os.queueEvent("redraw_screen")
	end
end

local function uiLoop()
	redraw()
	local tick = os.startTimer(0.5)
	local scroll = os.startTimer(0.15)
	while true do
		local event = { os.pullEvent() }
		local e = event[1]
		if e == "http_success" then
			handleHttpSuccess(event[2], event[3])
		elseif e == "http_failure" then
			handleHttpFailure(event[2], event[4])
		elseif e == "speaker_audio_empty" then
			if isOurSpeaker(event[2]) then
				retryTimer = nil
				stepAudio()
			end
		elseif e == "audio_update" then
			stepAudio()
		elseif e == "timer" then
			if event[2] == tick then
				tick = os.startTimer(0.5)
				if mode ~= "input" and not menu and tab == 1 and (is_loading or (playing and not paused)) then
					drawProgress()
				end
				if searching then os.queueEvent("redraw_screen") end
				if pending then armRetry() end
			elseif event[2] == scroll then
				scroll = os.startTimer(0.15)
				if marqueeStep() then drawFocusRow() end
			elseif event[2] == retryTimer then
				retryTimer = nil
				stepAudio()
			end
		elseif e == "redraw_screen" then
			redraw()
		elseif e == "term_resize" then
			width, height = term.getSize()
			redraw()
		elseif e == "char" then
			if mode == "input" then
				local ch = event[2]
				if ch ~= "\n" and ch ~= "\r" and #inputText < 160 then
					inputText = inputText .. ch
					redraw()
				end
			end
		elseif e == "paste" then
			if mode == "input" then
				inputText = inputText .. tostring(event[2]):gsub("[\r\n]", "")
				redraw()
			end
		elseif e == "key" then
			local k = event[2]
			if mode == "input" then
				if k == keys.backspace then
					if #inputText == 0 then
						mode = "browse"
					else
						inputText = inputText:sub(1, -2)
					end
					redraw()
				elseif k == keys.enter or k == keys.numPadEnter then
					submitInput()
				elseif k == keys.escape then
					mode = "browse"
					redraw()
				end
			elseif k == keys.slash then
				tab = 2
				mode = "input"
				inputText = searchText or ""
				redraw()
			else
				handleKey(k)
			end
		elseif e == "mouse_click" then
			clickAt(event[3], event[4], event[2])
		elseif e == "mouse_drag" then
			if tab == 1 and not menu and event[2] == 1 and event[4] == 11 then
				local vx1, vx2 = 4, width - 6
				if vx2 >= vx1 and event[3] >= vx1 and event[3] <= vx2 then
					setVolume((event[3] - vx1 + 0.5) / (vx2 - vx1 + 1) * 3)
				end
			end
		elseif e == "mouse_scroll" then
			local step = (event[2] == -1) and -1 or 1
			if menu then
				menu.sel = math.max(1, math.min(#menu.options, menu.sel + step))
				os.queueEvent("redraw_screen")
			elseif tab == 2 and results then
				resultSel = math.max(1, math.min(#results, resultSel + step * 3))
				os.queueEvent("redraw_screen")
			elseif tab == 3 then
				queueSel = math.max(1, math.min(math.max(1, #queue), queueSel + step * 3))
				os.queueEvent("redraw_screen")
			end
		end
	end
end

uiLoop()
