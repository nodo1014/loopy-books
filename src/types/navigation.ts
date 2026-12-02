import { PrimaryCategoryCode, SubCategoryCode } from '../constants/taxonomy';

export type BooksTabParamList = {
  HomeTab: undefined;
  DiscoverTab: undefined;
  LibraryTab: undefined;
  SettingsTab: undefined;
};

export type BooksStackParamList = {
  HomeMain: undefined;
  DiscoverMain: undefined;
  LibraryMain: undefined;
  SettingsMain: undefined;
  ShowDetail: { showId: string };
  CategoryShows: {
    primaryCode?: PrimaryCategoryCode;
    subCode?: SubCategoryCode;
    publisherId?: string;
    title: string;
  };
  ReviewDetail: undefined;
};
