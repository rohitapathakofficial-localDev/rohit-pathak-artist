// Lightbox modal for viewing enlarged portfolio artworks.
const lightbox = document.getElementById('lightbox');
const lightboxImg = lightbox.querySelector('img');
const closeBtn = document.getElementById('lightbox-close');

document.querySelectorAll('figure button').forEach((button) => {
  button.addEventListener('click', () => {
    const thumb = button.querySelector('img');
    lightboxImg.src = thumb.src;
    lightboxImg.alt = thumb.alt;
    lightbox.showModal();
  });
});

closeBtn.addEventListener('click', () => lightbox.close());

lightbox.addEventListener('click', (event) => {
  if (event.target === lightbox) {
    lightbox.close();
  }
});
