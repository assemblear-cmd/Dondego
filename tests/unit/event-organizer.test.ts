import { creditParts, eventOrganizer, isTicketPlatform, organizationName } from '@/lib/event-organizer';

describe('isTicketPlatform', () => {
  it('treats ticketing and listing sources as conduits', () => {
    expect(isTicketPlatform(['ticketera'])).toBe(true);
    expect(isTicketPlatform(['plataforma-cultural'])).toBe(true);
  });

  it('does not treat a venue that runs its own programme as one', () => {
    expect(isTicketPlatform(['teatro', 'sala-de-conciertos'])).toBe(false);
    expect(isTicketPlatform(['centro-cultural', 'teatro'])).toBe(false);
    expect(isTicketPlatform([])).toBe(false);
    expect(isTicketPlatform()).toBe(false);
  });

  it('keeps a producer as the organizer even when it also lists events', () => {
    // Fundación Teatro a Mil programmes the festival its own site lists.
    expect(isTicketPlatform(['productora', 'plataforma-cultural', 'teatro'])).toBe(false);
  });
});

describe('organizationName', () => {
  it('drops the room and keeps the house', () => {
    expect(organizationName('Centro Gabriela Mistral - GAM - Sala N1 (Edificio B, piso 2)')).toBe(
      'Centro Gabriela Mistral - GAM'
    );
    expect(organizationName('Songkick (Santiago metro)')).toBe('Songkick');
  });

  it('leaves a plain venue name alone', () => {
    expect(organizationName('Movistar Arena')).toBe('Movistar Arena');
    expect(organizationName('  Teatro  San Ginés ')).toBe('Teatro San Ginés');
  });
});

describe('eventOrganizer', () => {
  it('credits the venue running the night, not the platform it was listed on', () => {
    expect(
      eventOrganizer({
        theater: { name: 'Songkick (Santiago metro)', categories: ['plataforma-cultural'] },
        venue: 'Movistar Arena',
      })
    ).toBe('Movistar Arena');

    expect(
      eventOrganizer({
        theater: { name: 'PuntoTicket', categories: ['ticketera', 'plataforma-cultural'] },
        venue: 'Teatro Caupolicán',
      })
    ).toBe('Teatro Caupolicán');
  });

  it('credits the venue itself when the listing came off its own site', () => {
    // `venue` is the hall inside the house there, never the organizer.
    expect(
      eventOrganizer({
        theater: {
          name: 'Teatro Municipal de Santiago',
          categories: ['teatro', 'sala-de-conciertos'],
        },
        venue: 'Sala Principal',
      })
    ).toBe('Teatro Municipal de Santiago');

    expect(
      eventOrganizer({
        theater: { name: 'Teatro San Ginés', categories: ['teatro', 'sala-de-eventos'] },
        venue: 'Sala 2',
      })
    ).toBe('Teatro San Ginés');
  });

  it('falls back to the source when a platform listing names no venue', () => {
    expect(
      eventOrganizer({
        theater: { name: 'Passline Chile', categories: ['ticketera'] },
        venue: null,
      })
    ).toBe('Passline Chile');
  });

  it('returns null rather than an empty credit', () => {
    expect(eventOrganizer({ theater: { name: '  ', categories: ['teatro'] }, venue: '  ' })).toBeNull();
  });
});

describe('creditParts', () => {
  it('reads organisation first, then the room', () => {
    expect(
      creditParts({ organizer: { name: 'Teatro Municipal de Santiago' }, venue: 'Sala Arrau' })
    ).toEqual(['Teatro Municipal de Santiago', 'Sala Arrau']);
  });

  it('names a platform listing\'s venue once, not twice', () => {
    // Scraped through Ticketplus, so the credit *is* the venue it names.
    expect(
      creditParts({ organizer: { name: 'Club Subterráneo' }, venue: 'Club Subterráneo' })
    ).toEqual(['Club Subterráneo']);
  });

  it('drops what a listing does not have rather than printing a separator', () => {
    expect(creditParts({ organizer: null, venue: 'Blondie' })).toEqual(['Blondie']);
    expect(creditParts({ organizer: { name: 'MATUCANA 100' }, venue: '  ' })).toEqual(['MATUCANA 100']);
    expect(creditParts({ organizer: null, venue: null })).toEqual([]);
  });
});
