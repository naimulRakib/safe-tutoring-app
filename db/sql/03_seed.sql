-- =============================================================================
-- ScholarGrid — 03_seed.sql
-- Lookup lists. Areas match app/lib/dhaka-areas.ts exactly (the list the
-- current app already uses). Bangla area names are left empty on purpose
-- (fill them in once checked by a native speaker, not guessed here).
-- =============================================================================

insert into app.areas (name_en) values
  ('Adabor'), ('Azimpur'), ('Badda'), ('Banani'), ('Banasree'), ('Bangshal'),
  ('Baridhara'), ('Basabo'), ('Bashundhara'), ('Burichang'), ('Cantonment'),
  ('Chawkbazar'), ('Dakshinkhan'), ('Dhanmondi'), ('Farmgate'), ('Gulshan 1'),
  ('Gulshan 2'), ('Hazaribagh'), ('Jatrabari'), ('Kafrul'), ('Kamrangirchar'),
  ('Khilgaon'), ('Khilkhet'), ('Kotwali'), ('Lalbagh'), ('Mirpur 1'),
  ('Mirpur 10'), ('Mirpur 11'), ('Mirpur 12'), ('Mirpur 14'), ('Mohakhali'),
  ('Mohammadpur'), ('Motijheel'), ('New Market'), ('Pallabi'), ('Paltan'),
  ('Ramna'), ('Rampura'), ('Sabujbagh'), ('Shahbagh'), ('Sher-e-Bangla Nagar'),
  ('Shyampur'), ('Sutrapur'), ('Tejgaon'), ('Uttara'), ('Uttar Khan'),
  ('Vatara'), ('Wari');

insert into app.subjects (name_en, name_bn) values
  ('Bangla',                 'বাংলা'),
  ('English',                'ইংরেজি'),
  ('Mathematics',            'গণিত'),
  ('Higher Mathematics',     'উচ্চতর গণিত'),
  ('Physics',                'পদার্থবিজ্ঞান'),
  ('Chemistry',              'রসায়ন'),
  ('Biology',                'জীববিজ্ঞান'),
  ('ICT',                    'তথ্য ও যোগাযোগ প্রযুক্তি'),
  ('General Science',        'সাধারণ বিজ্ঞান'),
  ('Bangladesh & Global Studies', 'বাংলাদেশ ও বিশ্বপরিচয়'),
  ('Accounting',             'হিসাববিজ্ঞান'),
  ('Business Studies',       'ব্যবসায় শিক্ষা'),
  ('Economics',              'অর্থনীতি'),
  ('Statistics',             'পরিসংখ্যান'),
  ('Arabic',                 'আরবি'),
  ('Islamic Studies',        'ইসলাম শিক্ষা'),
  ('Spoken English',         'স্পোকেন ইংলিশ'),
  ('Admission Test Prep',    'ভর্তি পরীক্ষা প্রস্তুতি'),
  ('Programming',            'প্রোগ্রামিং');
