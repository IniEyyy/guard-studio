local function price(amount, rate)
  if amount < 0 then return nil, 'Invalid amount' end
  if amount > 100 then rate = rate * 0.9 end
  return amount * rate, 'Order total'
end

local total, label = price(120, 5)
print(label, total)
