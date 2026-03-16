import { render, screen } from '@testing-library/react';
import HomeUI from '../Ui';

describe('HomeUI', () => {
  it('renders a heading', () => {
    render(<HomeUI />);

    const heading = screen.getByRole('heading', {
      name: /find the perfect tutor/i,
    });

    expect(heading).toBeInTheDocument();
  });
});
