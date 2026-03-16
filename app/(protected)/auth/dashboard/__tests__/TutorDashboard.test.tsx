import { render, screen } from '@testing-library/react';
import TutorDashboard from '../TutorDashboard';
import { User } from '@supabase/supabase-js';

// Mock the ContractManager and ReviewManager components
jest.mock('@/app/component/dashboard/ContractManager', () => () => <div>ContractManager</div>);
jest.mock('@/app/component/reviews/ReviewManager', () => () => <div>ReviewManager</div>);

describe('TutorDashboard', () => {
  const mockUser = {
    id: 'test-user-id',
    // Add other user properties as needed
  } as User;

  it('renders the dashboard for a tutor', () => {
    render(<TutorDashboard user={mockUser} />);

    const heading = screen.getByRole('heading', {
      name: /tutor dashboard/i,
    });
    expect(heading).toBeInTheDocument();

    expect(screen.getByText('ContractManager')).toBeInTheDocument();
    expect(screen.getByText('ReviewManager')).toBeInTheDocument();
  });
});
