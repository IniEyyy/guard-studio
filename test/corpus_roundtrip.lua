-- Round-trip corpus: precedence, associativity, prefixexp, calls, tables, varargs.
local t = {}
local function pack(...) return { n = select('#', ...), ... } end

-- precedence and associativity
t[#t+1] = 2 + 3 * 4
t[#t+1] = (2 + 3) * 4
t[#t+1] = 2 ^ 3 ^ 2
t[#t+1] = -2 ^ 2
t[#t+1] = (-2) ^ 2
t[#t+1] = not 1 == 2
t[#t+1] = not (1 == 2)
t[#t+1] = 1 .. 2 .. 3
t[#t+1] = "a" .. "b" .. "c"
t[#t+1] = 7 // 2
t[#t+1] = 7 % 3
t[#t+1] = 1 | 2 ~ 3 & 4
t[#t+1] = 1 << 2 + 3
t[#t+1] = true and false or true
t[#t+1] = 1 < 2 == true
t[#t+1] = #("abc") + 1
t[#t+1] = -#"abc"

-- prefixexp shapes
local o = { m = function(self, x) return x * 2 end, k = { 9 } }
t[#t+1] = o:m(5)
t[#t+1] = o.k[1]
t[#t+1] = (function() return 11 end)()
t[#t+1] = (o.m)(o, 3)
t[#t+1] = pack(1, 2, 3).n
t[#t+1] = pack(...).n
local s = "hello"
t[#t+1] = s:upper()
t[#t+1] = ("world"):len()
t[#t+1] = string.rep("x", 3)
t[#t+1] = print and 1 or 2

-- sugar calls normalised
local function echo(x) return x end
t[#t+1] = echo{1,2,3}[2]
t[#t+1] = echo"str"

-- tables
local tbl = { 1, 2, [10] = "ten", name = "v", nested = { a = 1, b = { 2, 3 } }, [1+1] = "two" }
t[#t+1] = tbl[10]
t[#t+1] = tbl.nested.b[2]
t[#t+1] = tbl[2]

-- control flow
local acc = 0
for i = 1, 10 do if i % 2 == 0 then acc = acc + i else acc = acc - i end end
t[#t+1] = acc
local i = 0
while i < 5 do i = i + 1; if i == 3 then break end end
t[#t+1] = i
repeat i = i + 1 until i >= 7
t[#t+1] = i
for k, v in pairs(tbl.nested) do if type(v) == "number" then acc = acc + v end end
t[#t+1] = acc
for j = 10, 1, -2 do acc = acc + j end
t[#t+1] = acc

-- closures and upvalues
local function counter()
  local n = 0
  return function(d) n = n + d; return n end
end
local c = counter()
t[#t+1] = c(5)
t[#t+1] = c(3)

-- multiple assignment / returns
local a, b, c2 = 1, 2
t[#t+1] = tostring(a) .. tostring(b) .. tostring(c2)
local function multi() return 1, 2, 3 end
t[#t+1] = select('#', multi())
t[#t+1] = (multi())

-- goto and labels
do
  local z = 0
  ::top::
  z = z + 1
  if z < 4 then goto top end
  t[#t+1] = z
end

-- numeric literal spellings preserved (5.4 integer vs float)
t[#t+1] = math.type(1)
t[#t+1] = math.type(1.0)
t[#t+1] = 0x10
t[#t+1] = 1e3
t[#t+1] = .5
t[#t+1] = 3.

-- string escapes and long strings
t[#t+1] = "tab\there\nnewline\\slash\"quote"
t[#t+1] = [[long
string]]
t[#t+1] = [==[has ]=] inside]==]
t[#t+1] = "\65\66\67"
t[#t+1] = "\u{48}\u{49}"

-- semicolon-sensitive statement boundary
local q = 1
;(function() q = q + 1 end)()
t[#t+1] = q

for _, v in ipairs(t) do print(tostring(v)) end
print("OK " .. #t)