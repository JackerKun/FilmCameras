(function () {
  'use strict';

  const svgNamespace = 'http://www.w3.org/2000/svg';
  const linkNamespace = 'http://www.w3.org/1999/xlink';

  window.FilmCameraArtwork = function (current, asset, name) {
    let artwork = current;
    if (current.localName !== 'svg') {
      artwork = document.createElementNS(svgNamespace, 'svg');
      artwork.setAttribute('class', 'atlas-artwork');
      if (current.id) artwork.id = current.id;
      const tile = document.createElementNS(svgNamespace, 'svg');
      tile.setAttribute('overflow', 'hidden');
      tile.appendChild(document.createElementNS(svgNamespace, 'image'));
      artwork.appendChild(tile);
      current.replaceWith(artwork);
    }

    artwork.setAttribute('width', asset.width);
    artwork.setAttribute('height', asset.height);
    artwork.setAttribute('viewBox', '0 0 ' + asset.width + ' ' + asset.height);
    if (name) {
      artwork.setAttribute('aria-label', name);
      artwork.setAttribute('role', 'img');
    } else {
      artwork.setAttribute('aria-hidden', 'true');
    }

    const tile = artwork.firstElementChild;
    tile.setAttribute('width', asset.width);
    tile.setAttribute('height', asset.height);
    tile.setAttribute('viewBox', [asset.x, asset.y, asset.width, asset.height].join(' '));
    const sheet = tile.firstElementChild;
    sheet.setAttribute('width', asset.atlasWidth);
    sheet.setAttribute('height', asset.atlasHeight);
    sheet.setAttributeNS(linkNamespace, 'xlink:href', asset.path);
    return artwork;
  };
}());
