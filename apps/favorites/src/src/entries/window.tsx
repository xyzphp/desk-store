import { mount } from './shared';
import Bookmarks from '../features/bookmarks/Bookmarks';
import { WindowGuide } from './WindowGuide';
import './window.css';

mount(
  <>
    <Bookmarks />
    <WindowGuide />
  </>,
);
