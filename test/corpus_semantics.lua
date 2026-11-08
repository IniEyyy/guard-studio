local function pack(...) return { n = select('#', ...), ... } end
local function result(...)
  local values = {}
  for i = 1, select('#', ...) do values[i] = tostring(select(i, ...)) end
  print(table.concat(values, '|'))
end
local function multi() return 10, 20, 30 end
local function vargs(...) return pack((...)), pack(...), pack(multi()), pack((multi())) end
local a, b, c, d = vargs(1, 2, 3)
result(a.n, b.n, c.n, d.n)
result(pack((multi())).n, pack(multi()).n, pack(((multi()))).n)
result(({ (multi()) })[2] == nil, #({ multi() }))
local function returned() return (multi()) end
result(pack(returned()).n, pack(multi()).n)
local function factory() return function(...) return select('#', ...) end, 99 end
result((factory())(1, 2), ((factory()))(1))
local many = { multi() }
result(many[1], many[3])
result(not 1, not false, not (false), - -3, ~(~12))

local outer = 5
local function shadow()
  local outer = outer + 1
  local saved = function() return outer end
  do local outer = 88; result(outer) end
  local outer = outer + 2
  return outer, saved()
end
result(shadow())
result(outer)
local function recursive(n) if n == 0 then return 1 end return n * recursive(n - 1) end
result(recursive(8))
local function counters()
  local x = 0
  return function() x = x + 1; return x end, function() return x end
end
local inc, read = counters()
result(inc(), read(), inc(), read())
local n = 70
for n = n, n + 2 do result(n) end
result(n)
local k = 'outside'
for k, v in pairs({x=9}) do result(k, v) end
result(k)
local x = 9
repeat
  local x = x - 1
  result(x)
until x == 8
result(x)

local self = 'outside'
local obj = { value = 11 }
function obj:method(x)
  local function nested() return self.value + x end
  return nested()
end
result(obj:method(3), self)
local holder = { sub = {} }
function holder.sub.plus(a, b) return a + b end
result(holder.sub.plus(2, 3))
local f = function(a) return function(a) return a + 1 end, a end
local g, v = f(9)
result(g(2), v)

result(9007199254740993, 9223372036854775807, 0x7fffffffffffffff)
result(0x1.8p+3, 0x1p-2, math.type(1), math.type(1.0), math.type(0x1p0))
local text = '\0008\0012\2559\x00a\u{1F600}\z  \n done'
result(#text, string.byte(text, 1, 8))
result('é 中文', '(', ')')
local strings = { '', '\n', '\r', '\t', '\\', '"', '\0008', '\2559', [=[a\nb]=] }
for i, s in ipairs(strings) do result(i, #s, (s:gsub('.', function(ch) return string.format('%02x', ch:byte()) end))) end

local _ENV = setmetatable({ mark = 'sandbox' }, { __index = _ENV })
local function envread() return mark end
result(envread())
do
  local _ENV = setmetatable({ mark = 'inner' }, { __index = _ENV })
  result(mark)
end
result(mark)
local visits = 0
do
  ::again::
  visits = visits + 1
  if visits < 3 then goto again end
end
result(visits)

local function sensitive(a, b)
  if a < 0 then return nil, b, 'negative' end
  if a == b then
    if a == 0 then return 'zero' else return 'same', a end
  elseif a > b then
    a, b = b, a
  else
    b = b + 2
  end
  return a + b, a, b
end
for _, pair in ipairs({{-1,2},{0,0},{3,3},{9,1},{1,5}}) do
  local r = pack(sensitive(pair[1], pair[2]))
  for i = 1, r.n do print(i, tostring(r[i])) end
end
