// function add(a:number, b:number) {
//     return a + b
// };

// const result = add(1,"5");
// console.log(result)

type userId = string

interface User {
    id: userId
    fname: string
    lname?: string
    email: string
    contact: {
        mobile: string
    }
    address: {
        street: string
        pin: number
        country: string
    }
}

class InMemoryDB {
    private _db = new Map<userId, User>();
    constructor() {}

    public insertUser(data: User): userId{
        if(this._db.has(data.id)){
            throw new Error(`User with ID ${data.id} already exist.`)
        }
        this._db.set(data.id, data)
        return data.id
    }

    public updateUser(id: userId, updateData: Omit<User, "id">):boolean{
        if(this._db.has(id)){
            throw new Error(`User with ${id} not exist.`);
        }
        this._db.set(id, {...updateData, id});
        return true;
    }
}

const myDB = new InMemoryDB();
myDB.insertUser({
    id: "1",
    fname: "neeraj",
    email: "neeraj@dev.com",
    address: {
        country: "pak",
        pin: 2323,
        street: "old street"
    },
    contact: {
        mobile: "024245245"
    }

})

myDB.updateUser('1',
    {
    fname: "neeraj",
    email: "neeraj@dev.com",
    address: {
        country: "pak",
        pin: 2323,
        street: "old street"
    },
    contact: {
        mobile: "024245245"
    }
})