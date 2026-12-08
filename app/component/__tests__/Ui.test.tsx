import { render, screen } from '@testing-library/react';
import HomeUI from '../Ui';
import type { TutorCard } from '@/lib/portal/queries';

// The language button calls a server action and the router; neither exists in a unit test.
jest.mock('@/lib/i18n/actions', () => ({ setLang: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));

const tutor: TutorCard = {
  tutorId: '11111111-1111-4111-8111-111111111111',
  fullName: 'Nadia Rahman',
  gender: 'female',
  areaName: 'Dhanmondi',
  institution: 'Dhaka University',
  bio: null,
  experienceYears: 2,
  rateMin: 3000,
  rateMax: 5000,
  isVerified: true,
  subjectNames: ['Mathematics', 'Physics'],
  avgRating: 4.5,
  reviewCount: 2,
  classesTaught: 3,
};

describe('HomeUI (landing page)', () => {
  it('renders the headline', () => {
    render(<HomeUI />);
    expect(screen.getByRole('heading', { level: 1, name: /find a home tutor/i })).toBeInTheDocument();
  });

  it('sends visitors to sign up as a student or as a tutor', () => {
    render(<HomeUI />);
    expect(screen.getByRole('link', { name: /i need a tutor/i })).toHaveAttribute('href', '/signup?role=student');
    expect(screen.getByRole('link', { name: /i want to teach/i })).toHaveAttribute('href', '/signup?role=tutor');
  });

  it('shows the real tutors it is given, linked to their profiles', () => {
    render(<HomeUI featured={[tutor]} />);
    expect(screen.getByText('Nadia Rahman')).toBeInTheDocument();
    expect(screen.getByText('Dhanmondi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /nadia rahman/i })).toHaveAttribute('href', `/tutors/${tutor.tutorId}`);
  });

  it('shows no tutor section (and no placeholder tutor) when there are none yet', () => {
    render(<HomeUI featured={[]} />);
    expect(screen.queryByText(/tutors on scholargrid/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Sarah Jenkins')).not.toBeInTheDocument();
  });
});
