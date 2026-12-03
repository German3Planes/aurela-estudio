import {sqliteTable,text,integer} from "drizzle-orm/sqlite-core";
export const clients=sqliteTable("clients",{dni:text("dni").primaryKey(),salt:text("salt").notNull(),hash:text("hash").notNull()});
export const sessions=sqliteTable("sessions",{token:text("token").primaryKey(),dni:text("dni").notNull(),expires:integer("expires").notNull()});
export const albums=sqliteTable("albums",{id:text("id").primaryKey(),dni:text("dni").notNull(),title:text("title").notNull(),expires:integer("expires").notNull()});
export const media=sqliteTable("media",{id:text("id").primaryKey(),album:text("album").notNull(),name:text("name").notNull(),type:text("type").notNull()});
export const attempts=sqliteTable("attempts",{id:text("id").primaryKey(),count:integer("count").notNull(),until:integer("until").notNull()});

export const clientProfiles=sqliteTable("client_profiles",{
 dni:text("dni").primaryKey().notNull().references(()=>clients.dni,{onDelete:"cascade",onUpdate:"cascade"}),
 displayName:text("display_name").notNull(),
 greeting:text("greeting").notNull(),
 event:text("event").notNull(),
 partnerOne:text("partner_one"),
 partnerTwo:text("partner_two"),
 eventDate:text("event_date"),
 mapsUrl:text("maps_url"),
 driveUrl:text("drive_url"),
 contactsJson:text("contacts_json").notNull().default("[]"),
 guestSlug:text("guest_slug").unique(),
 inviteSalt:text("invite_salt"),
 inviteHash:text("invite_hash"),
});

export const guestSessions=sqliteTable("guest_sessions",{
 token:text("token").primaryKey(),
 dni:text("dni").notNull(),
 expires:integer("expires").notNull(),
});

export const mediaHighlights=sqliteTable("media_highlights",{
 mediaId:text("media_id").primaryKey().notNull().references(()=>media.id,{onDelete:"cascade",onUpdate:"cascade"}),
});
