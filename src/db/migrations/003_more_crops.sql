INSERT INTO crops (name, unit) VALUES
  ('Banana', 'quintal'),
  ('Cauliflower', 'quintal'),
  ('Carrot', 'quintal'),
  ('Tomato', 'quintal'),
  ('Potato', 'quintal')
ON CONFLICT (name) DO NOTHING;
