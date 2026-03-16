// Shared constants for profile forms

export const DHAKA_AREAS = [
  "Adabor", "Azimpur", "Badda", "Banani", "Bangshal", "Baridhara", "Basabo", "Bashundhara",
  "Banasree", "Cantonment", "Chawkbazar", "Dakshinkhan", "Dhanmondi", "Farmgate",
  "Gulshan 1", "Gulshan 2", "Hazaribagh", "Jatrabari", "Kafrul", "Kamrangirchar",
  "Khilgaon", "Khilkhet", "Kotwali", "Lalbagh", "Mirpur 1", "Mirpur 10", "Mirpur 11",
  "Mirpur 12", "Mirpur 14", "Mohakhali", "Mohammadpur", "Motijheel", "New Market",
  "Pallabi", "Paltan", "Ramna", "Rampura", "Sabujbagh", "Shahbagh", "Sher-e-Bangla Nagar",
  "Shyampur", "Sutrapur", "Tejgaon", "Uttara", "Uttar Khan", "Vatara", "Wari", "Burichang"
];

export const ACADEMIC_CLASSES = [
  "Class 1", "Class 2", "Class 3", "Class 4", "Class 5",
  "Class 6", "Class 7", "Class 8", "Class 9", "SSC Candidate",
  "HSC Candidate", "O-Level", "A-Level", "Admission Test"
];

export const SUBJECT_LIST = [
  "Bangla", "English", "Math", "Physics", "Chemistry",
  "Biology", "General Science", "ICT", "Accounting", "Economics", "Higher Math"
];

export const safeSplit = (input: any): string[] => {
  if (!input) return [];
  if (Array.isArray(input)) return input.map(String);
  return String(input).split(',').map(s => s.trim()).filter(Boolean);
};
