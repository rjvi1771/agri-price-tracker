INSERT INTO crops (name, unit) VALUES
  ('Banana', 'quintal'),
  ('Cauliflower', 'quintal'),
  ('Carrot', 'quintal')
ON CONFLICT (name) DO NOTHING;
