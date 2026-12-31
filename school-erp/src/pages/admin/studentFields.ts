import type { Field } from '../../components/FormModal';
import type { Discount, SchoolClass } from '../../types';

export const personalFields: Field[] = [
  { name: 'full_name', label: 'Full name', required: true }, { name: 'father_name', label: "Father's name", required: true },
  { name: 'mother_name', label: "Mother's name" }, { name: 'date_of_birth', label: 'Date of birth', type: 'date', required: true },
  { name: 'gender', label: 'Gender', type: 'select', required: true, options: [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }] },
  { name: 'mobile', label: 'Mobile number' }, { name: 'guardian_contact', label: 'Parent/guardian contact', required: true },
  { name: 'email', label: 'Email (optional)', type: 'email' }, { name: 'admission_date', label: 'Admission date', type: 'date', required: true },
  { name: 'address', label: 'Complete address', type: 'textarea', required: true },
];
export const placementFields = (classes: SchoolClass[], discounts: Discount[]): Field[] => [
  { name: 'class_id', label: 'Class', type: 'select', required: true, options: classes.filter((c) => c.status === 'active').map((c) => ({ value: c.id, label: c.name })) },
  { name: 'section_id', label: 'Section', type: 'select', required: true, options: (v) => classes.find((c) => c.id === v.class_id)?.sections.map((s) => ({ value: s.id, label: s.name })) ?? [] },
  { name: 'roll_no', label: 'Roll number', type: 'number', min: 1 },
  { name: 'discount_id', label: 'Fee discount', type: 'select', options: discounts.filter((d) => d.is_active).map((d) => ({ value: d.id, label: d.name })) },
  { name: 'uses_transport', label: 'Uses school transport', type: 'checkbox' },
];
export const nullable = (v: Record<string, any>) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === '' ? null : x]));
