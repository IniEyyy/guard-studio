local function price(amount, rate)
  if amount < 0 then return nil, 'Jumlah tidak valid' end
  if amount > 100 then rate = rate * 0.9 end
  return amount * rate, 'Total belanja'
end

local total, label = price(120, 5)
print(label, total)
