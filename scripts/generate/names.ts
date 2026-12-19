export type Language = 'pl' | 'en' | 'pt' | 'fi';

/** {x} is replaced with a surname from the city's faker locale. */
type Patterns = Record<string, string[]>;

export const NAME_PATTERNS: Partial<Record<Language, Patterns>> & { en: Patterns } = {
  pl: {
    vet: ['Przychodnia Weterynaryjna {x}', 'Gabinet Weterynaryjny {x}', 'Lecznica dla Zwierząt {x}'],
    groomer: ['Salon dla Psów {x}', 'Psi Fryzjer {x}'],
    behaviorist: ['Behawiorysta {x}', 'Poradnia Behawioralna {x}'],
    trainer: ['Szkoła dla Psów {x}', 'Trener Psów {x}'],
    pet_sitter: ['Opiekun Zwierząt {x}', 'Petsitter {x}'],
    pet_hotel: ['Hotel dla Zwierząt {x}', 'Psi Hotel {x}'],
    pet_cemetery: ['Cmentarz dla Zwierząt {x}', 'Tęczowy Most {x}'],
  },
  en: {
    vet: ['{x} Animal Clinic', '{x} Veterinary Surgery', '{x} Pet Hospital'],
    groomer: ['{x} Dog Grooming', '{x} Pet Spa'],
    behaviorist: ['{x} Pet Behaviour', '{x} Behaviour Practice'],
    trainer: ['{x} Dog Training', '{x} Dog School'],
    pet_sitter: ['{x} Pet Sitting', 'Walks with {x}'],
    pet_hotel: ['{x} Pet Hotel', '{x} Boarding Kennels'],
    pet_cemetery: ['{x} Pet Cemetery', '{x} Pet Memorial Gardens'],
  },
  pt: {
    vet: ['Clínica Veterinária {x}', 'Hospital Veterinário {x}'],
    groomer: ['Banhos e Tosquias {x}'],
    behaviorist: ['Comportamento Animal {x}'],
    trainer: ['Escola Canina {x}'],
    pet_sitter: ['Petsitting {x}'],
    pet_hotel: ['Hotel Canino {x}'],
    pet_cemetery: ['Cemitério de Animais {x}'],
  },
  fi: {
    vet: ['Eläinklinikka {x}', 'Eläinlääkäriasema {x}'],
    groomer: ['Trimmaamo {x}'],
    behaviorist: ['Eläinten Käytösneuvonta {x}'],
    trainer: ['Koirakoulu {x}'],
    pet_sitter: ['Lemmikkihoitaja {x}'],
    pet_hotel: ['Lemmikkihotelli {x}'],
    pet_cemetery: ['Lemmikkien Hautausmaa {x}'],
  },
};
