import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ImageLightbox } from './ImageLightbox';

describe('ImageLightbox', () => {
  it('renders image with download link and closes on Escape or backdrop click', () => {
    const onClose = vi.fn();
    render(
      <ImageLightbox
        src="/api/attachment?path=Attachments%2Fphoto.jpg"
        alt="Attachments/photo.jpg"
        onClose={onClose}
      />,
    );

    expect(screen.getByAltText('Attachments/photo.jpg')).toBeInTheDocument();
    expect(screen.getByTitle('Download')).toHaveAttribute('download', 'photo.jpg');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
