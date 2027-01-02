import { defineField, defineType } from 'sanity'

export const contactSettings = defineType({
  name: 'contactSettings',
  title: 'Contact Details',
  type: 'document',
  fields: [
    defineField({
      name: 'email',
      title: 'Contact Email',
      type: 'string',
    }),
    defineField({
      name: 'enquiryRecipients',
      title: 'Enquiry Emails Go To',
      description: 'Website enquiries are emailed to these addresses. Leave empty to use pavanirealtyco@gmail.com.',
      type: 'array',
      of: [{ type: 'string', validation: (rule) => rule.email() }],
    }),
    defineField({
      name: 'phone',
      title: 'Phone Number',
      type: 'string',
    }),
    defineField({
      name: 'address',
      title: 'Office Address',
      type: 'text',
      rows: 3,
    }),
    defineField({
      name: 'openingHours',
      title: 'Opening Hours',
      description: 'Days and times in this form: Mo-Fr 08:30-17:30, Sa 09:00-13:00 (Mo Tu We Th Fr Sa Su, 24-hour times). Google and AI assistants show them with the company. Leave empty if viewings are by appointment only.',
      type: 'string',
    }),
    defineField({
      name: 'officeLatitude',
      title: 'Office Map Position: Latitude',
      description: 'From Google Maps: right-click the office and copy the first number, for example -1.2676.',
      type: 'number',
    }),
    defineField({
      name: 'officeLongitude',
      title: 'Office Map Position: Longitude',
      description: 'The second number, for example 36.8108.',
      type: 'number',
    }),
    defineField({
      name: 'mapUrl',
      title: 'Google Maps Embed URL',
      type: 'url',
    }),
  ],
})
