// Lua code that runs before every Luau program: print / input, a simulated task scheduler
// (task.wait finishes instantly but in the right order) and the test helpers.
export const LUAU_PRELUDE = String.raw`
local __out = {}
local __captures = {}
local __testing = false
local __lenient = __LENIENT

local function __tostr(v)
  return tostring(v)
end

print = function(...)
  local t = table.pack(...)
  local parts = table.create(t.n)
  for i = 1, t.n do parts[i] = __tostr(t[i]) end
  local text = table.concat(parts, "\t") .. "\n"
  local cap = __captures[#__captures]
  if cap then
    table.insert(cap, text)
  elseif not __testing then
    table.insert(__out, text)
    __write("stdout", text)
  end
end

warn = function(...)
  local t = table.pack(...)
  local parts = table.create(t.n)
  for i = 1, t.n do parts[i] = __tostr(t[i]) end
  if not __testing then __write("stderr", table.concat(parts, "\t") .. "\n") end
end

input = function(prompt)
  return __input(if prompt == nil then "" else tostring(prompt))
end

-- Simulated time and a cooperative scheduler, like Roblox's task library.
local __clock = 0
local __queue = {}
local __seq = 0
local __cancelled = setmetatable({}, { __mode = "k" })
local __steps = 0

local function __schedule(at, co, args)
  __seq += 1
  table.insert(__queue, { at = at, seq = __seq, co = co, args = args })
end

local function __popDue()
  local best, bestIndex = nil, nil
  for i, item in __queue do
    if not best or item.at < best.at or (item.at == best.at and item.seq < best.seq) then
      best, bestIndex = item, i
    end
  end
  if bestIndex then table.remove(__queue, bestIndex) end
  return best
end

local function __resume(co, ...)
  if __cancelled[co] or coroutine.status(co) == "dead" then return end
  local ok, err = coroutine.resume(co, ...)
  if not ok then error(err, 0) end
end

local function __step()
  local item = __popDue()
  if not item then return false end
  if item.at > __clock then __clock = item.at end
  __steps += 1
  if __clock > 600 or __steps > 200000 then
    error("Tasks kept running for over 10 minutes of simulated time. Is there a loop that never stops?", 0)
  end
  __resume(item.co, table.unpack(item.args, 1, item.args.n))
  return true
end

task = {}

function task.spawn(fn, ...)
  local co = if type(fn) == "thread" then fn else coroutine.create(fn)
  __resume(co, ...)
  return co
end

function task.defer(fn, ...)
  local co = if type(fn) == "thread" then fn else coroutine.create(fn)
  __schedule(__clock, co, table.pack(...))
  return co
end

function task.delay(seconds, fn, ...)
  local co = if type(fn) == "thread" then fn else coroutine.create(fn)
  __schedule(__clock + (seconds or 0), co, table.pack(...))
  return co
end

function task.wait(seconds)
  seconds = seconds or 0
  local co = coroutine.running()
  if not coroutine.isyieldable() then
    error("task.wait can only be used inside a task", 2)
  end
  local start = __clock
  __schedule(__clock + seconds, co, table.pack())
  coroutine.yield()
  return __clock - start
end

function task.cancel(co)
  __cancelled[co] = true
end

function time()
  return __clock
end

function __spawnMain(fn)
  task.spawn(fn)
end

function __drain()
  while __step() do end
end

-- Test helpers
local __tests = {}

local function __fail(message)
  error({ __redline = true, message = message }, 0)
end

local function __loose(s)
  return (string.gsub(string.lower(tostring(s)), "[%s,%.!]", ""))
end

local function __show(v, depth)
  depth = depth or 0
  if type(v) == "string" then return string.format("%q", v) end
  if type(v) ~= "table" then return tostring(v) end
  if depth > 2 then return "{...}" end
  local parts = {}
  local n = #v
  for i = 1, n do table.insert(parts, __show(v[i], depth + 1)) end
  local keys = {}
  for k in v do
    if not (type(k) == "number" and k >= 1 and k <= n and k % 1 == 0) then table.insert(keys, k) end
  end
  table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
  for _, k in keys do
    local key = if type(k) == "string" and string.match(k, "^[%a_][%w_]*$") then k else "[" .. __show(k, depth + 1) .. "]"
    table.insert(parts, key .. " = " .. __show(v[k], depth + 1))
  end
  return "{" .. table.concat(parts, ", ") .. "}"
end

local function __deepEqual(a, b)
  if a == b then return true end
  if type(a) ~= "table" or type(b) ~= "table" then
    return type(a) == "number" and type(b) == "number" and a ~= a and b ~= b
  end
  for k, v in a do
    if not __deepEqual(v, b[k]) then return false end
  end
  for k in b do
    if a[k] == nil then return false end
  end
  return true
end

function test(name, fn)
  table.insert(__tests, { name = name, fn = fn })
end

function expect(condition, message)
  if not condition then __fail(message or "Not quite right yet.") end
end

function eq(actual, expected, label)
  if not __deepEqual(actual, expected) then
    __fail((if label then label .. ": e" else "E") .. "xpected " .. __show(expected) .. " but got " .. __show(actual) .. ".")
  end
end

function near(actual, expected, label)
  if type(actual) ~= "number" or math.abs(actual - expected) > 1e-6 then
    __fail((if label then label .. ": e" else "E") .. "xpected about " .. tostring(expected) .. " but got " .. __show(actual) .. ".")
  end
end

function same(a, b)
  if __lenient then return __loose(a) == __loose(b) end
  return string.match(tostring(a), "^%s*(.-)%s*$") == string.match(tostring(b), "^%s*(.-)%s*$")
end

function OUTPUT()
  return table.concat(__out)
end

function printed(text)
  local out = table.concat(__out)
  if string.find(out, text, 1, true) then return true end
  return __lenient and string.find(__loose(out), __loose(text), 1, true) ~= nil
end

function capture(fn, ...)
  table.insert(__captures, {})
  local args = table.pack(...)
  local co = coroutine.create(function() return fn(table.unpack(args, 1, args.n)) end)
  local ok, err = pcall(function()
    __resume(co)
    while coroutine.status(co) ~= "dead" do
      if not __step() then error("The function is still waiting for something that never happens.", 0) end
    end
  end)
  local text = table.concat(table.remove(__captures))
  if not ok then error(err, 0) end
  return text
end

function throws(fn, ...)
  local ok, err = pcall(fn, ...)
  if ok then return nil end
  return if type(err) == "table" and err.__redline then err.message else tostring(err)
end

function __runTests()
  __testing = true
  for _, t in __tests do
    local co = coroutine.create(t.fn)
    local ok, err = pcall(function()
      __resume(co)
      while coroutine.status(co) ~= "dead" do
        if not __step() then error("This check is waiting for a task that never finishes.", 0) end
      end
    end)
    if ok then
      __report(t.name, true, "")
    elseif type(err) == "table" and err.__redline then
      __report(t.name, false, err.message)
    else
      __report(t.name, false, (string.gsub(tostring(err), '^%[string "main%.luau"%]:%d+: ', "")))
    end
  end
end
`;
